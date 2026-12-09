"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn, signOut, type LoginErrorCode } from "@/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { hmac } from "@/lib/crypto";
import { sendEmail } from "@/lib/email/send";
import { hashPassword, passwordSchema } from "@/lib/auth/password";
import { isStaff } from "@/lib/auth/permissions";
import { hit, RATE_LIMITS } from "@/lib/auth/rate-limit";
import { consumeAuthToken, issueAuthToken } from "@/lib/auth/tokens";
import { sendVerificationEmail } from "@/lib/auth/verification";
import { emailSchema, isDisposableEmail, safeCallbackPath } from "@/lib/auth/validation";
import { getLogger } from "@/lib/observability/logger";
import { checkRegistration } from "@/lib/ops/launch";
import { GATE_MESSAGES } from "@/lib/ops/launch-rules";
import { loginNeedsChallenge, TURNSTILE_FIELD, verifyTurnstile } from "@/lib/security/turnstile";

const log = getLogger({ module: "auth-actions" });

/** Versi Syarat & Ketentuan yang disetujui saat registrasi (PRD 6.10, 20). */
const TERMS_VERSION = "2026-12-draft";

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

const emailKey = (email: string) => hmac(`rl:${email}`, env().HASH_PEPPER);

// ─── Login ─────────────────────────────────────────────────────

export type LoginState = {
  error?: LoginErrorCode | "unknown" | "challenge";
  step: "password" | "totp";
  /** Wajib Turnstile pada percobaan berikutnya (setelah beberapa kali gagal). */
  challenge?: boolean;
};

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const code = String(formData.get("code") ?? "").trim() || undefined;
  const callbackUrl = safeCallbackPath(formData.get("callbackUrl"));
  const ip = await clientIp();

  // Setelah beberapa kali gagal, setiap percobaan (termasuk langkah 2FA) wajib lolos Turnstile.
  if (await loginNeedsChallenge(email, ip)) {
    if (!(await verifyTurnstile(formData.get(TURNSTILE_FIELD), ip, "login"))) {
      return { error: "challenge", step: code ? "totp" : "password", challenge: true };
    }
  }

  try {
    await signIn("credentials", { email, password, code, redirect: false });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      const errCode = error.code as LoginErrorCode;
      const step = errCode === "totp_required" || errCode === "totp_invalid" ? "totp" : "password";
      const challenge = await loginNeedsChallenge(email, ip);
      return { error: errCode === "totp_required" ? undefined : errCode, step, challenge };
    }
    if (error instanceof AuthError) {
      log.error({ type: error.type }, "login gagal (AuthError)");
      return { error: "unknown", step: "password" };
    }
    throw error;
  }

  const user = await db.user.findUnique({ where: { email }, select: { role: true } });
  const home = user && isStaff(user.role) ? "/admin" : "/dashboard";
  redirect(callbackUrl ?? home);
}

export async function logoutAction() {
  await signOut({ redirectTo: "/" });
}

// ─── Registrasi ────────────────────────────────────────────────

const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(80, "Nama maksimal 80 karakter."),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal("on", { error: "Kamu perlu menyetujui Syarat & Ketentuan dan Kebijakan Refund." }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    error: "Konfirmasi password belum sama.",
  })
  .refine((d) => !isDisposableEmail(d.email), {
    path: ["email"],
    error: "Gunakan email pribadi atau kantor, bukan email sekali pakai.",
  });

export type RegisterState = {
  ok?: boolean;
  email?: string;
  formError?: string;
  fieldErrors?: Partial<
    Record<"name" | "email" | "password" | "confirmPassword" | "acceptTerms" | "inviteCode", string>
  >;
};

export async function registerAction(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: RegisterState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof NonNullable<RegisterState["fieldErrors"]>;
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors };
  }

  const ip = await clientIp();
  if (!(await verifyTurnstile(formData.get(TURNSTILE_FIELD), ip, "register"))) {
    return {
      formError: "Verifikasi keamanan belum lolos. Selesaikan verifikasi di atas tombol, lalu coba lagi.",
    };
  }
  if (!(await hit(`register:ip:${ip}`, RATE_LIMITS.registerPerIp)).ok) {
    return { formError: "Terlalu banyak pendaftaran dari jaringan ini. Coba lagi dalam 1 jam." };
  }

  // Soft launch (PRD §25 Phase 9): kode undangan & kuota pelanggan. Dicek untuk semua email
  // agar hasilnya tidak membocorkan apakah sebuah email sudah terdaftar.
  const gate = await checkRegistration(formData.get("inviteCode"));
  if (!gate.ok) {
    return gate.reason === "invite_required" || gate.reason === "invite_invalid"
      ? { fieldErrors: { inviteCode: GATE_MESSAGES[gate.reason] } }
      : { formError: GATE_MESSAGES[gate.reason] };
  }

  const { name, email, password } = parsed.data;
  const existing = await db.user.findUnique({ where: { email } });

  if (!existing) {
    const passwordHash = await hashPassword(password);
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { email, name, passwordHash, termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION },
        select: { id: true, email: true, name: true },
      });
      await tx.wallet.create({ data: { userId: created.id } });
      return created;
    });
    await sendVerificationEmail(user);
  } else if (!existing.emailVerifiedAt) {
    // Email terdaftar tapi belum diverifikasi: kirim ulang link (dibatasi).
    if ((await hit(`verify:${emailKey(email)}`, RATE_LIMITS.resendVerificationPerEmail)).ok) {
      await sendVerificationEmail(existing);
    }
  }
  // Respons sama untuk email baru maupun terdaftar, agar tidak membocorkan keberadaan akun.
  return { ok: true, email };
}

export async function resendVerificationAction(
  _prev: { sent?: boolean },
  formData: FormData,
): Promise<{ sent?: boolean }> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (parsed.success) {
    const email = parsed.data;
    if ((await hit(`verify:${emailKey(email)}`, RATE_LIMITS.resendVerificationPerEmail)).ok) {
      const user = await db.user.findUnique({ where: { email } });
      if (user && !user.emailVerifiedAt && user.status === "ACTIVE") await sendVerificationEmail(user);
    }
  }
  return { sent: true };
}

// ─── Lupa & reset password ─────────────────────────────────────

export async function forgotPasswordAction(
  _prev: { sent?: boolean; error?: string },
  formData: FormData,
): Promise<{ sent?: boolean; error?: string }> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Format email belum benar." };
  const email = parsed.data;
  if (!(await verifyTurnstile(formData.get(TURNSTILE_FIELD), await clientIp(), "forgot"))) {
    return { error: "Verifikasi keamanan belum lolos. Selesaikan verifikasi, lalu kirim lagi." };
  }

  if ((await hit(`forgot:${emailKey(email)}`, RATE_LIMITS.forgotPasswordPerEmail)).ok) {
    const user = await db.user.findUnique({ where: { email } });
    if (user && user.status === "ACTIVE" && user.passwordHash) {
      const token = await issueAuthToken({ userId: user.id, type: "PASSWORD_RESET" });
      await sendEmail({
        to: user.email,
        template: "reset-password",
        props: { name: user.name, url: `${env().APP_URL}/reset-password?token=${token}` },
      });
    }
  }
  return { sent: true };
}

const resetSchema = z
  .object({
    token: z.string().min(20).max(128),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    error: "Konfirmasi password belum sama.",
  });

export type ResetState = { error?: string; fieldErrors?: { password?: string; confirmPassword?: string } };

export async function resetPasswordAction(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const parsed = resetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: ResetState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "password" || key === "confirmPassword") fieldErrors[key] ??= issue.message;
    }
    if (Object.keys(fieldErrors).length) return { fieldErrors };
    return { error: "Link reset tidak valid. Minta link baru dari halaman Lupa password." };
  }

  const claimed = await consumeAuthToken(parsed.data.token, "PASSWORD_RESET");
  if (!claimed) {
    return { error: "Link reset sudah kedaluwarsa atau sudah dipakai. Minta link baru." };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const now = new Date();
  const user = await db.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: claimed.userId },
      // sessionVersion naik → semua sesi lama otomatis tidak valid.
      data: { passwordHash, sessionVersion: { increment: 1 }, lockedUntil: null, failedLoginCount: 0 },
      select: { id: true, email: true, name: true },
    });
    await tx.session.updateMany({ where: { userId: updated.id, revokedAt: null }, data: { revokedAt: now } });
    return updated;
  });

  await sendEmail({ to: user.email, template: "password-changed", props: { name: user.name, time: now } });
  redirect("/login?reset=1");
}

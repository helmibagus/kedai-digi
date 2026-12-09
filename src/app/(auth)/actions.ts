"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn, signOut, type LoginErrorCode } from "@/auth";
import {
  homePathFor,
  registerCustomer,
  requestPasswordReset,
  resendVerification,
  resetPassword,
} from "@/server/auth/accounts";
import { passwordSchema } from "@/server/auth/password";
import { hit, RATE_LIMITS } from "@/server/auth/rate-limit";
import { emailSchema, isDisposableEmail, safeCallbackPath } from "@/server/auth/validation";
import { getLogger } from "@/server/observability/logger";
import { checkRegistration } from "@/server/ops/launch";
import { isBlocked } from "@/server/security/blocklist";
import { GATE_MESSAGES } from "@/server/ops/launch-rules";
import { loginNeedsChallenge, TURNSTILE_FIELD, verifyTurnstile } from "@/server/security/turnstile";

const log = getLogger({ module: "auth-actions" });

async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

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

  // Daftar blokir (PRD 19) hanya untuk pelanggan, agar staf tidak terkunci karena salah isi IP.
  if ((await isBlocked({ email, ip })) && (await homePathFor(email)) !== "/admin") {
    log.warn({ ip }, "login ditolak daftar blokir");
    return { error: "unknown", step: "password" };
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

  // Penanda sekali pakai untuk event GA4 "login" (dibaca & dihapus oleh LoginEvent di browser).
  (await cookies()).set("kd_ev", "login", { maxAge: 60, path: "/", sameSite: "lax", httpOnly: false });
  redirect(callbackUrl ?? (await homePathFor(email)));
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
  if (await isBlocked({ email: parsed.data.email, ip })) {
    log.warn({ ip }, "registrasi ditolak daftar blokir");
    return { formError: "Pendaftaran tidak dapat diproses. Hubungi kami lewat halaman Kontak." };
  }

  const gate = await checkRegistration(formData.get("inviteCode"));
  if (!gate.ok) {
    return gate.reason === "invite_required" || gate.reason === "invite_invalid"
      ? { fieldErrors: { inviteCode: GATE_MESSAGES[gate.reason] } }
      : { formError: GATE_MESSAGES[gate.reason] };
  }

  const { name, email, password } = parsed.data;
  await registerCustomer({ name, email, password });
  // Respons sama untuk email baru maupun terdaftar, agar tidak membocorkan keberadaan akun.
  return { ok: true, email };
}

export async function resendVerificationAction(
  _prev: { sent?: boolean },
  formData: FormData,
): Promise<{ sent?: boolean }> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (parsed.success) await resendVerification(parsed.data);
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

  await requestPasswordReset(email);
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

  const r = await resetPassword(parsed.data.token, parsed.data.password);
  if (!r.ok) return { error: "Link reset sudah kedaluwarsa atau sudah dipakai. Minta link baru." };
  redirect("/login?reset=1");
}

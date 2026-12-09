import "server-only";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { hmac } from "@/server/crypto";
import { sendEmail } from "@/server/email/send";
import { getBusinessUncached } from "@/server/legal/business";
import { termsVersion } from "@/server/legal/business-rules";
import { hashPassword } from "./password";
import { isStaff } from "./permissions";
import { hit, RATE_LIMITS } from "./rate-limit";
import { consumeAuthToken, issueAuthToken } from "./tokens";
import { sendVerificationEmail } from "./verification";

/**
 * Akun pelanggan: registrasi, verifikasi ulang, lupa & reset password (PRD 6.10).
 * Semua fungsi memberi hasil yang sama untuk email terdaftar maupun tidak, agar tidak
 * membocorkan keberadaan akun.
 */

const emailKey = (email: string) => hmac(`rl:${email}`, env().HASH_PEPPER);

/** Halaman tujuan setelah login: staf ke /admin, pelanggan ke /dashboard. */
export async function homePathFor(email: string): Promise<"/admin" | "/dashboard"> {
  const user = await db.user.findUnique({ where: { email }, select: { role: true } });
  return user && isStaff(user.role) ? "/admin" : "/dashboard";
}

/** Buat akun + wallet, lalu kirim link verifikasi. Email terdaftar yang belum diverifikasi dikirimi ulang. */
export async function registerCustomer(input: { name: string; email: string; password: string }) {
  const { name, email, password } = input;
  const existing = await db.user.findUnique({ where: { email } });
  if (!existing) {
    const passwordHash = await hashPassword(password);
    // Versi S&K yang disetujui = tanggal berlaku dokumen legal saat ini (PRD 6.10, 20).
    const version = termsVersion(await getBusinessUncached());
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { email, name, passwordHash, termsAcceptedAt: new Date(), termsVersion: version },
        select: { id: true, email: true, name: true },
      });
      await tx.wallet.create({ data: { userId: created.id } });
      return created;
    });
    await sendVerificationEmail(user);
  } else if (!existing.emailVerifiedAt) {
    await resendVerification(email);
  }
}

/** Kirim ulang link verifikasi (dibatasi per email). */
export async function resendVerification(email: string) {
  if (!(await hit(`verify:${emailKey(email)}`, RATE_LIMITS.resendVerificationPerEmail)).ok) return;
  const user = await db.user.findUnique({ where: { email } });
  if (user && !user.emailVerifiedAt && user.status === "ACTIVE") await sendVerificationEmail(user);
}

/** Kirim link reset password bila akun aktif dan punya password (dibatasi per email). */
export async function requestPasswordReset(email: string) {
  if (!(await hit(`forgot:${emailKey(email)}`, RATE_LIMITS.forgotPasswordPerEmail)).ok) return;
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

/** Ganti password dengan token reset; semua sesi lama dicabut. */
export async function resetPassword(token: string, password: string): Promise<{ ok: boolean }> {
  const claimed = await consumeAuthToken(token, "PASSWORD_RESET");
  if (!claimed) return { ok: false };
  const passwordHash = await hashPassword(password);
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
  return { ok: true };
}

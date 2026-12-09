import "server-only";
import { sendEmail } from "@/server/email/send";
import { env } from "@/server/env";
import { db } from "@/server/db";
import { consumeAuthToken, issueAuthToken } from "./tokens";

/** Kirim (ulang) email verifikasi dengan token baru. */
export async function sendVerificationEmail(user: { id: string; email: string; name: string | null }) {
  const token = await issueAuthToken({ userId: user.id, type: "EMAIL_VERIFICATION" });
  return sendEmail({
    to: user.email,
    template: "verify-email",
    props: { name: user.name, url: `${env().APP_URL}/verify-email?token=${token}` },
  });
}

/** Konsumsi token verifikasi email; true bila token valid (email ditandai terverifikasi). */
export async function verifyEmailToken(token: string): Promise<boolean> {
  const claimed = await consumeAuthToken(token, "EMAIL_VERIFICATION");
  if (!claimed) return false;
  await db.user.updateMany({
    where: { id: claimed.userId, emailVerifiedAt: null },
    data: { emailVerifiedAt: new Date() },
  });
  return true;
}

/** Pelanggan yang belum terverifikasi (untuk kirim ulang dari admin). */
export function findUnverifiedCustomer(id: string) {
  return db.user.findFirst({
    where: { id, role: "CUSTOMER", emailVerifiedAt: null },
    select: { id: true, email: true, name: true },
  });
}

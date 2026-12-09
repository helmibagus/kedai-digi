import "server-only";
import { sendEmail } from "@/lib/email/send";
import { env } from "@/lib/env";
import { issueAuthToken } from "./tokens";

/** Kirim (ulang) email verifikasi dengan token baru. */
export async function sendVerificationEmail(user: { id: string; email: string; name: string | null }) {
  const token = await issueAuthToken({ userId: user.id, type: "EMAIL_VERIFICATION" });
  return sendEmail({
    to: user.email,
    template: "verify-email",
    props: { name: user.name, url: `${env().APP_URL}/verify-email?token=${token}` },
  });
}

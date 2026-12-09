import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { consumeAuthToken } from "@/lib/auth/tokens";

/**
 * GET /verify-email?token=… (link dari email verifikasi).
 * Token sekali pakai; setelah berhasil diarahkan ke halaman login.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const claimed = await consumeAuthToken(token, "EMAIL_VERIFICATION");
  const target = new URL("/login", request.nextUrl);

  if (!claimed) {
    target.searchParams.set("verify", "invalid");
    return NextResponse.redirect(target);
  }

  await db.user.updateMany({
    where: { id: claimed.userId, emailVerifiedAt: null },
    data: { emailVerifiedAt: new Date() },
  });
  target.searchParams.set("verify", "ok");
  return NextResponse.redirect(target);
}

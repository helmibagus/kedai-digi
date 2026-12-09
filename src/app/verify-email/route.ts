import { NextResponse, type NextRequest } from "next/server";
import { verifyEmailToken } from "@/server/auth/verification";

/**
 * GET /verify-email?token=… (link dari email verifikasi).
 * Token sekali pakai; setelah berhasil diarahkan ke halaman login.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const target = new URL("/login", request.nextUrl);

  if (!(await verifyEmailToken(token))) {
    target.searchParams.set("verify", "invalid");
    return NextResponse.redirect(target);
  }

  target.searchParams.set("verify", "ok");
  return NextResponse.redirect(target);
}

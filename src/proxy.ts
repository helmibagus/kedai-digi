import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { isRole, isStaff } from "@/server/auth/permissions";

/**
 * Proxy (dulu "middleware"): requestId untuk setiap request + pengalihan cepat
 * berbasis JWT. Ini BUKAN satu-satunya kontrol akses — DAL (src/server/auth/session.ts)
 * tetap memeriksa sesi ke database di setiap halaman/aksi.
 */
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const incoming = req.headers.get("x-request-id");
  const requestId = incoming && /^[A-Za-z0-9_-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-request-id", requestId);

  const token = req.auth?.user;
  const role = token && isRole(token.role) ? token.role : null;
  const signedIn = Boolean(token?.id && role);

  const redirectTo = (path: string) => {
    const res = NextResponse.redirect(new URL(path, req.nextUrl));
    res.headers.set("x-request-id", requestId);
    return res;
  };

  const needsLogin = pathname.startsWith("/dashboard") || pathname.startsWith("/admin");
  if (needsLogin && !signedIn) {
    return redirectTo(`/login?callbackUrl=${encodeURIComponent(pathname + search)}`);
  }

  // Pelanggan tidak punya urusan di /admin. Kewajiban 2FA admin diperiksa di DAL
  // (requireStaff) berdasarkan database, bukan dari JWT yang bisa usang.
  if (pathname.startsWith("/admin") && role && !isStaff(role)) {
    return redirectTo("/dashboard");
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("x-request-id", requestId);
  return res;
});

export const config = {
  matcher: [
    // Semua kecuali aset statis & gambar.
    "/((?!_next/static|_next/image|brand/|fonts/|icon.svg|apple-icon|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};

import type { NextAuthConfig } from "next-auth";
import type {} from "next-auth/jwt";
import { isRole, type Role } from "@/server/auth/permissions";

/**
 * Konfigurasi Auth.js yang ringan (tanpa database) untuk proxy.ts.
 * Validasi penuh sesi (dicabut? user aktif? sessionVersion cocok?) ada di src/auth.ts
 * dan dijalankan di setiap Server Component / Server Action / Route Handler lewat DAL.
 */

export type MfaState = "none" | "verified" | "setup_required";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      name?: string | null;
      role: Role;
      mfa: MfaState;
    };
  }
  interface User {
    role?: Role;
    mfa?: MfaState;
    sessionVersion?: number;
    clientIp?: string | null;
    clientUserAgent?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid?: string;
    sid?: string;
    role?: Role;
    mfa?: MfaState;
    sv?: number;
    /** Batas absolut sesi (epoch detik), lebih pendek untuk staff. */
    sexp?: number;
  }
}

export const authConfig = {
  trustHost: true,
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    // Batas cookie; batas sesi sebenarnya per role (token.sexp & tabel Session).
    maxAge: 30 * 24 * 60 * 60,
  },
  providers: [],
  callbacks: {
    session({ session, token }) {
      // Sesi melewati batas absolut per role → dianggap belum login.
      if (!(token.uid && token.role && isRole(token.role) && isTokenFresh(token))) {
        return { expires: session.expires } as typeof session;
      }
      Object.assign(session.user, {
        id: token.uid,
        email: token.email ?? "",
        name: token.name,
        role: token.role,
        mfa: token.mfa ?? "none",
      });
      return session;
    },
  },
} satisfies NextAuthConfig;

/** Token masih dalam batas sesi absolut? (dipakai proxy tanpa akses DB) */
export function isTokenFresh(token: { sexp?: number } | null | undefined): boolean {
  return Boolean(token?.sexp && token.sexp * 1000 > Date.now());
}

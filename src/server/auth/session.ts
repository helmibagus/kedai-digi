import "server-only";
import { forbidden, redirect, unauthorized } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/server/db";
import { can, isStaff, requiresTwoFactor, type Permission, type Role } from "./permissions";

/**
 * Data Access Layer untuk autentikasi & otorisasi.
 * Setiap Server Component, Server Action, dan Route Handler yang menyentuh data
 * pribadi WAJIB lewat fungsi di sini — jangan percaya proxy/UI saja.
 */

export type CurrentUser = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
};

/** User yang sedang login (sesi sudah divalidasi ke DB di callback jwt), atau null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      emailVerifiedAt: true,
      twoFactorEnabled: true,
    },
  });
  if (!user || user.status !== "ACTIVE") return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
    twoFactorEnabled: user.twoFactorEnabled,
  };
}

/** Wajib login. Halaman → redirect ke /login; gunakan `requireUserOrThrow` di API. */
export async function requireUser(callbackPath?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(callbackPath ? `/login?callbackUrl=${encodeURIComponent(callbackPath)}` : "/login");
  }
  return user;
}

/**
 * Wajib staff (SUPPORT/FINANCE/ADMIN/SUPER_ADMIN). ADMIN & SUPER_ADMIN tanpa 2FA aktif
 * diarahkan ke halaman setup 2FA dan tidak bisa mengakses fitur admin lain.
 */
export async function requireStaff(options: { allowWithoutTwoFactor?: boolean } = {}) {
  const user = await requireUser("/admin");
  if (!isStaff(user.role)) forbidden();
  if (requiresTwoFactor(user.role) && !user.twoFactorEnabled && !options.allowWithoutTwoFactor) {
    redirect("/admin/security?setup=required");
  }
  return user;
}

/** Wajib memiliki permission tertentu (permission matrix PRD 6.4). */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireStaff();
  if (!can(user.role, permission)) forbidden();
  return user;
}

/** Versi untuk Route Handler / Server Action yang mengembalikan JSON alih-alih redirect. */
export async function requirePermissionOrThrow(permission: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) unauthorized();
  if (!isStaff(user.role) || !can(user.role, permission)) forbidden();
  if (requiresTwoFactor(user.role) && !user.twoFactorEnabled) forbidden();
  return user;
}

/** Sesi aktif pengguna, terbaru dulu (untuk panel keamanan akun). */
export function listActiveSessions(userId: string) {
  return db.session.findMany({
    where: { userId, revokedAt: null, expires: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, userAgent: true, ip: true, lastSeenAt: true, createdAt: true },
    take: 20,
  });
}

/** Cabut semua sesi pengguna (termasuk perangkat ini): sessionVersion naik + sesi ditandai dicabut. */
export async function revokeAllSessions(userId: string) {
  const now = new Date();
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } }),
    db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } }),
  ]);
}

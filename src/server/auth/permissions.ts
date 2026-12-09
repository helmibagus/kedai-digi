/**
 * Role & permission matrix (PRD v1.4, section 6.4).
 *
 * Modul ini murni (tanpa I/O) agar bisa dipakai di proxy, server, dan test.
 * Permission SELALU diperiksa di server untuk setiap endpoint/aksi; UI hanya
 * menyembunyikan tombol sebagai kenyamanan, bukan sebagai kontrol akses.
 */

export const ROLES = ["CUSTOMER", "SUPPORT", "FINANCE", "ADMIN", "SUPER_ADMIN"] as const;
export type Role = (typeof ROLES)[number];

/** Role yang masuk area /admin. */
export const STAFF_ROLES: readonly Role[] = ["SUPPORT", "FINANCE", "ADMIN", "SUPER_ADMIN"];

/** Role yang WAJIB 2FA TOTP (PRD 6.4, 19). */
export const TWO_FACTOR_REQUIRED_ROLES: readonly Role[] = ["ADMIN", "SUPER_ADMIN"];

export const PERMISSIONS = [
  "orders.view",
  "customers.view",
  "customers.manage",
  "customers.reset2fa",
  "tickets.handle",
  "delivery.reveal",
  "catalog.manage",
  "pricing.manage",
  "refund.request",
  "refund.process",
  "wallet.adjust.request",
  "wallet.adjust.approve",
  "deposits.review",
  "reports.finance.view",
  "content.manage",
  "payments.configure",
  "admins.manage",
  "logs.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * Tingkat akses per permission:
 * - "allow"   → boleh langsung.
 * - "request" → hanya boleh MENGAJUKAN; butuh persetujuan role lain (maker-checker).
 * - "approve" → boleh menyetujui pengajuan (tidak untuk pengajuannya sendiri).
 * - "reason"  → boleh, tapi wajib alasan tertulis + re-authentication + AuditLog.
 */
export type Access = "allow" | "request" | "approve" | "reason";

type Matrix = Record<Permission, Partial<Record<Role, Access>>>;

export const PERMISSION_MATRIX: Matrix = {
  "orders.view": { SUPPORT: "allow", FINANCE: "allow", ADMIN: "allow", SUPER_ADMIN: "allow" },
  "customers.view": { SUPPORT: "allow", FINANCE: "allow", ADMIN: "allow", SUPER_ADMIN: "allow" },
  // Bekukan wallet / tangguhkan akun: wajib alasan tertulis (PRD 15).
  "customers.manage": { FINANCE: "reason", ADMIN: "reason", SUPER_ADMIN: "reason" },
  "customers.reset2fa": { SUPER_ADMIN: "reason" },
  "tickets.handle": { SUPPORT: "allow", ADMIN: "allow", SUPER_ADMIN: "allow" },
  "delivery.reveal": { SUPER_ADMIN: "reason" },
  "catalog.manage": { ADMIN: "allow", SUPER_ADMIN: "allow" },
  "pricing.manage": { ADMIN: "allow", SUPER_ADMIN: "allow" },
  // Refund manual: SUPPORT mengajukan; FINANCE/ADMIN/SUPER_ADMIN memproses.
  "refund.request": { SUPPORT: "request", FINANCE: "allow", ADMIN: "allow", SUPER_ADMIN: "allow" },
  "refund.process": { FINANCE: "allow", ADMIN: "allow", SUPER_ADMIN: "allow" },
  // Adjustment saldo: FINANCE/ADMIN mengajukan, hanya SUPER_ADMIN menyetujui.
  "wallet.adjust.request": { FINANCE: "request", ADMIN: "request" },
  "wallet.adjust.approve": { SUPER_ADMIN: "approve" },
  "deposits.review": { FINANCE: "allow", SUPER_ADMIN: "allow" },
  "reports.finance.view": { FINANCE: "allow", ADMIN: "allow", SUPER_ADMIN: "allow" },
  "content.manage": { SUPPORT: "allow", ADMIN: "allow", SUPER_ADMIN: "allow" },
  "payments.configure": { SUPER_ADMIN: "allow" },
  "admins.manage": { SUPER_ADMIN: "allow" },
  "logs.view": { ADMIN: "allow", SUPER_ADMIN: "allow" },
};

/** Aksi sensitif yang mewajibkan re-authentication (PRD 6.4). */
export const REAUTH_REQUIRED: readonly Permission[] = [
  "wallet.adjust.request",
  "wallet.adjust.approve",
  "refund.process",
  "payments.configure",
  "delivery.reveal",
  "customers.manage",
  "customers.reset2fa",
];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function accessFor(role: Role, permission: Permission): Access | undefined {
  return PERMISSION_MATRIX[permission][role];
}

export function can(role: Role, permission: Permission): boolean {
  return accessFor(role, permission) !== undefined;
}

export function isStaff(role: Role): boolean {
  return STAFF_ROLES.includes(role);
}

export function requiresTwoFactor(role: Role): boolean {
  return TWO_FACTOR_REQUIRED_ROLES.includes(role);
}

export function requiresReauth(permission: Permission): boolean {
  return REAUTH_REQUIRED.includes(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return PERMISSIONS.filter((p) => can(role, p));
}

/**
 * Aturan maker-checker: pengaju tidak boleh memutuskan pengajuannya sendiri, dan
 * pemutus harus memegang permission persetujuan yang sesuai.
 */
export function canDecideApproval(params: {
  deciderId: string;
  deciderRole: Role;
  requesterId: string;
  approvalPermission: Permission;
}): { ok: true } | { ok: false; reason: "SELF_APPROVAL" | "FORBIDDEN" } {
  if (params.deciderId === params.requesterId) return { ok: false, reason: "SELF_APPROVAL" };
  const access = accessFor(params.deciderRole, params.approvalPermission);
  if (access !== "approve" && access !== "allow") return { ok: false, reason: "FORBIDDEN" };
  return { ok: true };
}

/** Lama sesi absolut per role (PRD 6.4: sesi admin lebih pendek). */
export function sessionMaxAgeSeconds(role: Role): number {
  return isStaff(role) ? 12 * 60 * 60 : 30 * 24 * 60 * 60;
}

export const ROLE_LABELS: Record<Role, string> = {
  CUSTOMER: "Pelanggan",
  SUPPORT: "Support",
  FINANCE: "Finance",
  ADMIN: "Admin",
  SUPER_ADMIN: "Super Admin",
};

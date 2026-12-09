"use server";

import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { signOut } from "@/auth";
import { writeAuditLog } from "@/lib/audit";
import { db } from "@/lib/db";
import { isStaff, requiresTwoFactor } from "@/lib/auth/permissions";
import { hit, RATE_LIMITS } from "@/lib/auth/rate-limit";
import { verifyReauthentication } from "@/lib/auth/reauth";
import { requireUser } from "@/lib/auth/session";
import {
  beginTwoFactorEnrollment,
  confirmTwoFactorEnrollment,
  disableTwoFactor,
} from "@/lib/auth/two-factor";

export type TwoFactorSetupState =
  | { step: "idle"; error?: string }
  | { step: "scan"; qrSvg: string; secret: string; error?: string }
  | { step: "done"; recoveryCodes: string[] };

/**
 * Alur aktivasi 2FA dalam satu aksi (agar state QR terbawa ke langkah konfirmasi):
 * - intent=start   → buat secret & QR (secret disimpan terenkripsi, belum aktif)
 * - intent=confirm → verifikasi kode pertama → aktif + kode pemulihan (ditampilkan sekali)
 */
export async function twoFactorSetupAction(
  prev: TwoFactorSetupState,
  formData: FormData,
): Promise<TwoFactorSetupState> {
  const user = await requireUser();
  const intent = formData.get("intent");

  if (intent === "start") {
    if (user.twoFactorEnabled) return { step: "idle", error: "2FA sudah aktif." };
    const { secret, uri } = await beginTwoFactorEnrollment(user.id, user.email);
    const qrSvg = await QRCode.toString(uri, {
      type: "svg",
      margin: 1,
      color: { dark: "#1B2420", light: "#FFFFFF" },
    });
    return { step: "scan", qrSvg, secret };
  }

  if (intent !== "confirm" || prev.step !== "scan") return { step: "idle" };
  if (!(await hit(`2fa-setup:${user.id}`, RATE_LIMITS.twoFactorPerUser)).ok) {
    return { ...prev, error: "Terlalu banyak percobaan. Tunggu 15 menit, lalu coba lagi." };
  }
  const result = await confirmTwoFactorEnrollment(user.id, String(formData.get("code") ?? ""));
  if (!result.ok) {
    return {
      ...prev,
      error: "Kode belum cocok. Pastikan jam di ponsel diatur otomatis, lalu masukkan kode terbaru.",
    };
  }
  await writeAuditLog({
    actorId: user.id,
    action: "auth.2fa.enabled",
    entityType: "User",
    entityId: user.id,
  });
  return { step: "done", recoveryCodes: result.recoveryCodes };
}

export async function disableTwoFactorAction(
  _prev: { error?: string },
  formData: FormData,
): Promise<{ error?: string }> {
  const user = await requireUser();
  if (requiresTwoFactor(user.role)) {
    return { error: "2FA wajib untuk akun admin dan tidak bisa dinonaktifkan." };
  }
  const check = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "") || undefined,
  });
  if (!check.ok) {
    return {
      error:
        check.reason === "rate_limited"
          ? "Terlalu banyak percobaan. Tunggu 15 menit."
          : "Password atau kode 2FA salah.",
    };
  }
  await disableTwoFactor(user.id);
  await writeAuditLog({
    actorId: user.id,
    action: "auth.2fa.disabled",
    entityType: "User",
    entityId: user.id,
  });
  redirect("/dashboard/security?2fa=off");
}

/** Keluar dari semua perangkat (termasuk perangkat ini). */
export async function logoutAllDevicesAction() {
  const user = await requireUser();
  const now = new Date();
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } }),
    db.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } }),
  ]);
  if (isStaff(user.role)) {
    await writeAuditLog({
      actorId: user.id,
      action: "auth.logout_all",
      entityType: "User",
      entityId: user.id,
    });
  }
  await signOut({ redirectTo: "/login" });
}

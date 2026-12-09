"use server";

import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";
import { verifyReauthentication } from "@/lib/auth/reauth";
import { requirePermissionOrThrow } from "@/lib/auth/session";
import { db } from "@/lib/db";
import {
  getPaymentConfig,
  PAYMENT_SETTING_KEY,
  validatePaymentConfig,
  type PaymentConfig,
} from "@/lib/wallet/config";

const rupiah = (v: FormDataEntryValue | null): bigint | null => {
  const d = String(v ?? "").replace(/[^\d]/g, "");
  return d && d.length <= 10 ? BigInt(d) : null;
};

const int = (v: FormDataEntryValue | null): number | null => {
  const n = Number(String(v ?? "").trim());
  return Number.isInteger(n) ? n : null;
};

/**
 * Simpan pengaturan pembayaran (SUPER_ADMIN). Mengaktifkan/mengubah batas uang masuk
 * butuh re-authentication dan tercatat di AuditLog.
 */
export async function savePaymentSettingsAction(formData: FormData) {
  const user = await requirePermissionOrThrow("payments.configure");
  const r = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok)
    redirect(`/admin/pembayaran?pesan=${r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal"}`);

  const fields = {
    minDeposit: rupiah(formData.get("minDeposit")),
    maxDeposit: rupiah(formData.get("maxDeposit")),
    dailyMaxPerUser: rupiah(formData.get("dailyMaxPerUser")),
    feePerTransaction: rupiah(formData.get("feePerTransaction")),
    expirationMinutes: int(formData.get("expirationMinutes")),
    maxOpenPerUser: int(formData.get("maxOpenPerUser")),
  };
  if (Object.values(fields).some((v) => v === null)) redirect("/admin/pembayaran?pesan=tidak-valid");
  const next: PaymentConfig = {
    qrisEnabled: formData.get("qrisEnabled") === "on",
    minDeposit: fields.minDeposit!,
    maxDeposit: fields.maxDeposit!,
    dailyMaxPerUser: fields.dailyMaxPerUser!,
    feePerTransaction: fields.feePerTransaction!,
    expirationMinutes: fields.expirationMinutes!,
    maxOpenPerUser: fields.maxOpenPerUser!,
  };
  const error = validatePaymentConfig(next);
  if (error) redirect(`/admin/pembayaran?pesan=tidak-valid&detail=${encodeURIComponent(error)}`);

  const before = await getPaymentConfig();
  const show = (c: PaymentConfig) => ({
    qrisEnabled: c.qrisEnabled,
    minDeposit: c.minDeposit.toString(),
    maxDeposit: c.maxDeposit.toString(),
    dailyMaxPerUser: c.dailyMaxPerUser.toString(),
    feePerTransaction: c.feePerTransaction.toString(),
    expirationMinutes: c.expirationMinutes,
    maxOpenPerUser: c.maxOpenPerUser,
  });
  const value = show(next);
  await db.$transaction(async (tx) => {
    await tx.siteSetting.upsert({
      where: { key: PAYMENT_SETTING_KEY },
      create: { key: PAYMENT_SETTING_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    await writeAuditLog({
      tx,
      actorId: user.id,
      action: "payments.settings.update",
      entityType: "SiteSetting",
      entityId: PAYMENT_SETTING_KEY,
      before: show(before),
      after: value,
    });
  });
  redirect("/admin/pembayaran?pesan=disimpan");
}

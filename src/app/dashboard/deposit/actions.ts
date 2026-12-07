"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getPaymentConfig, validateDepositAmount } from "@/lib/wallet/config";

/**
 * Buat deposit. Payment gateway QRIS dihubungkan di Phase 4; sampai saat itu deposit
 * belum bisa dibuat dan pengguna diberi tahu dengan jelas (tidak ada deposit "menggantung").
 */
export async function createDepositAction(formData: FormData) {
  await requireUser("/dashboard/deposit");
  const config = await getPaymentConfig();
  const custom = String(formData.get("custom") ?? "").trim();
  const raw = custom || String(formData.get("preset") ?? "");
  const amount = validateDepositAmount(raw, config);
  if (typeof amount === "string") redirect(`/dashboard/deposit?galat=${encodeURIComponent(amount)}`);
  if (!config.qrisEnabled) redirect("/dashboard/deposit?pesan=belum-tersedia");
  // Phase 4: buat Deposit + Payment QRIS lalu arahkan ke halaman pembayaran.
  redirect("/dashboard/deposit?pesan=belum-tersedia");
}

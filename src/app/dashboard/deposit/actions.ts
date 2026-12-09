"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { getRequestId } from "@/server/observability/request-id";
import { cancelDeposit, createDeposit } from "@/server/payment/deposits";
import { getPaymentConfig, validateDepositAmount } from "@/server/wallet/config";

const back = (galat: string): never => redirect(`/dashboard/deposit?galat=${encodeURIComponent(galat)}`);

/** Buat deposit QRIS lalu buka halaman pembayaran (QR). */
export async function createDepositAction(formData: FormData) {
  const user = await requireUser("/dashboard/deposit");
  const config = await getPaymentConfig();
  const custom = String(formData.get("custom") ?? "").trim();
  const raw = custom || String(formData.get("preset") ?? "");
  const amount = validateDepositAmount(raw, config);
  if (typeof amount === "string") back(amount);

  const result = await createDeposit({
    userId: user.id,
    amount: amount as bigint,
    customerName: user.name?.trim() || user.email.split("@")[0]!,
    requestId: await getRequestId(),
  });
  if (!result.ok) back(result.message);
  redirect(`/dashboard/deposit/${(result as { depositId: string }).depositId}`);
}

export async function cancelDepositAction(formData: FormData) {
  const user = await requireUser("/dashboard/deposit");
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) redirect("/dashboard/deposit/history");
  await cancelDeposit(id.data, user.id);
  redirect(`/dashboard/deposit/${id.data}`);
}

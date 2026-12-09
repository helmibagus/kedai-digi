"use server";

import { getUserDeposit } from "@/server/wallet/queries";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { env } from "@/server/env";
import { buildSignedWebhook } from "@/server/payment/mock";
import { getPaymentAdapter } from "@/server/payment/registry";
import { handlePaymentWebhook } from "@/server/payment/webhook";

/**
 * HANYA development + gateway tiruan: kirim webhook "paid" bertanda tangan untuk deposit
 * milik sendiri, melewati jalur verifikasi yang sama dengan gateway sungguhan.
 */
export async function simulatePaymentAction(formData: FormData) {
  const user = await requireUser("/dashboard/deposit");
  const adapter = getPaymentAdapter();
  if (env().APP_ENV !== "development" || adapter?.code !== "mock") redirect("/dashboard/deposit");
  const id = z.string().uuid().parse(formData.get("id"));
  // Kembali ke halaman asal (deposit atau pesanan QRIS) — hanya path internal dashboard.
  const backRaw = String(formData.get("back") ?? "");
  const back = /^\/dashboard\/[a-z0-9/_-]+$/i.test(backRaw) ? backRaw : `/dashboard/deposit/${id}`;
  const deposit = await getUserDeposit(user.id, id);
  const p = deposit?.payment;
  if (!p?.providerReference) redirect(back);
  const event = String(formData.get("event")) === "expired" ? "payment.expired" : "payment.paid";
  const { rawBody, headers } = buildSignedWebhook({
    event,
    transaction_id: p.providerReference,
    external_order_id: p.reference,
    total_amount: Number(p.amount),
    paid_at: new Date().toISOString(),
  });
  await handlePaymentWebhook("mock", rawBody, headers, { adapter });
  redirect(back);
}

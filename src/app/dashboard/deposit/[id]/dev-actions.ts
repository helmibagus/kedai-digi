"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { buildSignedWebhook } from "@/lib/payment/mock";
import { getPaymentAdapter } from "@/lib/payment/registry";
import { handlePaymentWebhook } from "@/lib/payment/webhook";

/**
 * HANYA development + gateway tiruan: kirim webhook "paid" bertanda tangan untuk deposit
 * milik sendiri, melewati jalur verifikasi yang sama dengan gateway sungguhan.
 */
export async function simulatePaymentAction(formData: FormData) {
  const user = await requireUser("/dashboard/deposit");
  const adapter = getPaymentAdapter();
  if (env().APP_ENV !== "development" || adapter?.code !== "mock") redirect("/dashboard/deposit");
  const id = z.string().uuid().parse(formData.get("id"));
  const deposit = await db.deposit.findFirst({ where: { id, userId: user.id }, include: { payment: true } });
  const p = deposit?.payment;
  if (!p?.providerReference) redirect(`/dashboard/deposit/${id}`);
  const event = String(formData.get("event")) === "expired" ? "payment.expired" : "payment.paid";
  const { rawBody, headers } = buildSignedWebhook({
    event,
    transaction_id: p.providerReference,
    external_order_id: p.reference,
    total_amount: Number(p.amount),
    paid_at: new Date().toISOString(),
  });
  await handlePaymentWebhook("mock", rawBody, headers, { adapter });
  redirect(`/dashboard/deposit/${id}`);
}

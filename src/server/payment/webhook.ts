import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { sha256 } from "@/server/crypto/hash";
import { db } from "@/server/db";
import { hit } from "@/server/auth/rate-limit";
import { getLogger } from "@/server/observability/logger";
import { sendAdminAlert } from "@/server/ops/alerts";
import { getPaymentConfig } from "@/server/wallet/config";
import { settleDirectOrder } from "@/server/orders/direct-qris";
import { creditDeposit, reverseDeposit } from "@/server/wallet/operations";
import { cancelUnpaidOrders } from "./deposits";
import { getPaymentAdapterByCode } from "./registry";
import { transitionFor } from "./status";
import type { PaymentAdapter, PaymentEvent } from "./types";

const log = getLogger({ module: "payment-webhook" });

export type WebhookOutcome = { status: number; body: { ok: boolean; result?: string; error?: string } };

/**
 * Proses webhook gateway (PRD 7.2):
 * 1. Verifikasi tanda tangan dari body mentah. Gagal → 401, tidak ada yang ditulis.
 * 2. Simpan event (unik per provider+eventId). Event yang sudah diproses → 200 "duplicate".
 * 3. Cocokkan ke Payment lewat referensi gateway DAN referensi internal.
 * 4. Terapkan transisi status (status.ts), lalu kreditkan saldo lewat creditDeposit yang
 *    idempoten. Pembayaran telat / nominal beda → antrean review admin.
 *
 * Kesalahan data (payment tidak ditemukan dsb.) dijawab 200 agar gateway tidak mengulang
 * tanpa akhir; dicatat di PaymentWebhookEvent.error untuk ditinjau.
 */
export async function handlePaymentWebhook(
  providerCode: string,
  rawBody: string,
  headers: Headers,
  opts: { adapter?: PaymentAdapter; nowMs?: number } = {},
): Promise<WebhookOutcome> {
  const adapter = opts.adapter ?? getPaymentAdapterByCode(providerCode);
  if (!adapter) return { status: 404, body: { ok: false, error: "provider tidak aktif" } };

  const verified = adapter.verifyWebhook(rawBody, headers, opts.nowMs);
  if (!verified.ok) {
    log.warn({ provider: adapter.code, reason: verified.reason }, "webhook ditolak");
    // PRD 13: webhook gagal verifikasi berulang → alert (≥5 dalam 10 menit).
    const burst = await hit(`webhook-fail:${adapter.code}`, { limit: 4, windowSec: 600 }).catch(() => ({
      ok: true,
    }));
    if (!burst.ok) {
      await sendAdminAlert({
        kind: "webhook_verification",
        title: `Webhook ${adapter.name} berulang kali gagal verifikasi`,
        lines: [
          `Alasan terakhir: ${verified.reason}.`,
          "Periksa kecocokan webhook secret di Vercel dan dashboard gateway, atau ada pihak yang mencoba memalsukan webhook.",
        ],
        dedupeKey: `webhook-fail:${adapter.code}`,
        dedupeHours: 1,
        ctaPath: "/admin/pembayaran",
      });
    }
    return { status: verified.status, body: { ok: false, error: "verifikasi gagal" } };
  }
  const event = verified.event;

  const stored = await storeEvent(adapter.code, event, rawBody);
  if (stored.processed) return { status: 200, body: { ok: true, result: "duplicate" } };

  try {
    const result = await applyEvent(adapter.code, event);
    await db.paymentWebhookEvent.update({
      where: { id: stored.id },
      data: {
        processedAt: new Date(),
        paymentId: result.paymentId ?? undefined,
        error: result.error ?? null,
      },
    });
    return { status: 200, body: { ok: true, result: result.result } };
  } catch (error) {
    // Error tak terduga (DB dsb.): 500 agar gateway mengirim ulang; event belum processed.
    log.error({ err: error, provider: adapter.code, eventId: event.eventId }, "webhook gagal diproses");
    await db.paymentWebhookEvent
      .update({ where: { id: stored.id }, data: { error: String(error).slice(0, 500) } })
      .catch(() => {});
    return { status: 500, body: { ok: false, error: "gagal diproses" } };
  }
}

async function storeEvent(provider: string, event: PaymentEvent, rawBody: string) {
  try {
    const row = await db.paymentWebhookEvent.create({
      data: {
        provider,
        eventId: event.eventId,
        paymentReference: event.reference ?? event.providerReference,
        payloadHash: sha256(rawBody),
        payload: redactPayload(event.payload) as Prisma.InputJsonValue,
        verificationStatus: "VERIFIED",
      },
      select: { id: true },
    });
    return { id: row.id, processed: false };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await db.paymentWebhookEvent.findUniqueOrThrow({
        where: { provider_eventId: { provider, eventId: event.eventId } },
        select: { id: true, processedAt: true },
      });
      return { id: existing.id, processed: existing.processedAt !== null };
    }
    throw error;
  }
}

/** Nama pelanggan tidak perlu disimpan di jejak webhook. */
function redactPayload(p: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(p).filter(([k]) => k !== "customer_name"));
}

type Applied = { result: string; paymentId?: string; error?: string };

async function applyEvent(provider: string, event: PaymentEvent): Promise<Applied> {
  if (event.type === "other") return { result: "ignored" };

  const payment = event.providerReference
    ? await db.payment.findUnique({
        where: { provider_providerReference: { provider, providerReference: event.providerReference } },
        include: { deposit: { select: { id: true } } },
      })
    : null;
  if (!payment)
    return { result: "unknown_payment", error: "Payment tidak ditemukan untuk referensi gateway" };
  if (event.reference && event.reference !== payment.reference) {
    return { result: "reference_mismatch", paymentId: payment.id, error: "Referensi internal tidak cocok" };
  }

  const amountMatches = event.amount === null ? event.type !== "paid" : event.amount === payment.amount;
  const fee = event.type === "paid" ? (await getPaymentConfig()).feePerTransaction : 0n;
  const transition = await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ status: string }>>`
      SELECT "status"::text AS "status" FROM "Payment" WHERE "id" = ${payment.id}::uuid FOR UPDATE`;
    const current = rows[0]!.status as typeof payment.status;
    const t = transitionFor(current, event.type, { amountMatches });
    if (t.action === "update") {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: t.next,
          ...(t.review ? { reviewFlag: true } : {}),
          ...(event.type === "paid"
            ? {
                paidAt: event.paidAt ?? new Date(),
                fee,
                netAmount: (event.amount ?? payment.amount) - fee,
              }
            : {}),
        },
      });
      if (event.type === "expired" || event.type === "cancelled") {
        await tx.deposit.updateMany({
          where: { paymentId: payment.id, status: { in: ["PENDING", "WAITING_PAYMENT"] } },
          data: { status: event.type === "expired" ? "EXPIRED" : "FAILED" },
        });
        await cancelUnpaidOrders(
          tx,
          [payment.id],
          event.type === "expired" ? "Waktu pembayaran QRIS habis" : "Pembayaran QRIS dibatalkan gateway",
        );
      }
    }
    return t;
  });

  if (!payment.deposit) return { result: `payment_${transition.action}`, paymentId: payment.id };
  const depositId = payment.deposit.id;

  if (event.type === "paid") {
    // Selalu dipanggil (juga saat Payment sudah PAID): creditDeposit idempoten, sehingga
    // proses yang sempat terputus setelah Payment PAID tetap menyelesaikan kredit saldo.
    const credit = await creditDeposit(depositId, { paidAmount: event.amount ?? -1n });
    if (credit.status === "needs_review") {
      await db.payment.update({ where: { id: payment.id }, data: { reviewFlag: true } });
      log.warn({ depositId, reason: credit.reason }, "pembayaran masuk antrean review");
    }
    if (credit.status === "credited" || credit.status === "already_credited") {
      // QRIS langsung: saldo dari pembayaran ini langsung dipakai untuk pesanannya. Idempoten;
      // gagal di sini tidak menggagalkan webhook (uang sudah aman sebagai saldo).
      try {
        await settleDirectOrder(payment.id);
      } catch (error) {
        log.error({ err: error, paymentId: payment.id }, "penyelesaian pesanan QRIS gagal");
      }
    }
    return { result: credit.status, paymentId: payment.id };
  }
  if (event.type === "refunded" && transition.action === "update") {
    await reverseDeposit(depositId, { reason: "Dana dikembalikan oleh gateway" });
    return { result: "reversed", paymentId: payment.id };
  }
  return {
    result: transition.action === "update" ? `payment_${transition.next.toLowerCase()}` : "noop",
    paymentId: payment.id,
  };
}

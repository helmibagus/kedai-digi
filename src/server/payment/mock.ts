import { randomInt, randomUUID } from "node:crypto";
import { signWebhook, verifySignature } from "./signature";
import type { CreatedQris, CreateQrisInput, PaymentAdapter, PaymentEventType, VerifyResult } from "./types";

/**
 * Gateway tiruan untuk development & E2E. Meniru QRISGate (kode unik, webhook HMAC)
 * supaya seluruh jalur deposit → webhook → saldo bisa diuji tanpa akun merchant.
 * Registry hanya memakainya di APP_ENV=development, tidak pernah di Preview/Production.
 */
export const MOCK_WEBHOOK_SECRET = "kedai-digi-mock-webhook-secret-dev-only";

export class MockPaymentAdapter implements PaymentAdapter {
  readonly code = "mock";
  readonly name = "Gateway tiruan (dev)";
  readonly method = "QRIS" as const;
  readonly supportsStatusCheck = false;

  async createQris(input: CreateQrisInput): Promise<CreatedQris> {
    const uniqueCode = BigInt(randomInt(1, 11));
    const total = input.amount + uniqueCode;
    return {
      providerReference: `mock_${randomUUID()}`,
      baseAmount: input.amount,
      uniqueCode,
      totalAmount: total,
      // Bukan QRIS sungguhan; cukup untuk dirender sebagai kode QR.
      qrString: `00020101021226MOCK.KEDAIDIGI|${input.reference}|${total}`,
      checkoutUrl: null,
      expiresAt: new Date(Date.now() + input.expiresInMinutes * 60_000),
    };
  }

  verifyWebhook(rawBody: string, headers: Headers, nowMs = Date.now()): VerifyResult {
    const sig = verifySignature({
      secret: MOCK_WEBHOOK_SECRET,
      timestamp: headers.get("x-qrisgate-timestamp"),
      signature: headers.get("x-qrisgate-signature"),
      rawBody,
      nowMs,
    });
    if (!sig.ok) return { ok: false, status: 401, reason: sig.reason };
    const b = JSON.parse(rawBody) as {
      event: string;
      transaction_id: string;
      external_order_id: string;
      total_amount: number;
      paid_at?: string;
    };
    const type: PaymentEventType =
      b.event === "payment.paid"
        ? "paid"
        : b.event === "payment.expired"
          ? "expired"
          : b.event === "payment.cancelled"
            ? "cancelled"
            : b.event === "payment.refunded"
              ? "refunded"
              : "other";
    return {
      ok: true,
      event: {
        eventId: headers.get("x-qrisgate-delivery-id") ?? randomUUID(),
        type,
        providerReference: b.transaction_id,
        reference: b.external_order_id,
        amount: BigInt(b.total_amount),
        paidAt: b.paid_at ? new Date(b.paid_at) : null,
        payload: b as unknown as Record<string, unknown>,
      },
    };
  }
}

/** Bangun webhook bertanda tangan, untuk simulasi pembayaran di dev dan test. */
export function buildSignedWebhook(
  body: {
    event: string;
    transaction_id: string;
    external_order_id: string;
    total_amount: number;
    paid_at?: string;
  },
  opts: { secret?: string; deliveryId?: string; timestampMs?: number } = {},
): { rawBody: string; headers: Headers } {
  const rawBody = JSON.stringify(body);
  const timestamp = String(Math.floor((opts.timestampMs ?? Date.now()) / 1000));
  const headers = new Headers({
    "content-type": "application/json",
    "x-qrisgate-event": body.event,
    "x-qrisgate-timestamp": timestamp,
    "x-qrisgate-signature": signWebhook(opts.secret ?? MOCK_WEBHOOK_SECRET, timestamp, rawBody),
    "x-qrisgate-delivery-id": opts.deliveryId ?? randomUUID(),
    "x-qrisgate-attempt": "1",
  });
  return { rawBody, headers };
}

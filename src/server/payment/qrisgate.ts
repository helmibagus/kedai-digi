import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { verifySignature } from "./signature";
import {
  PaymentProviderError,
  type CreatedQris,
  type CreateQrisInput,
  type PaymentAdapter,
  type PaymentEventType,
  type VerifyResult,
} from "./types";

/**
 * Adapter QRISGate (https://qrisgate.web.id/docs).
 *
 * - `POST /api/v1/transactions` (Bearer API key) membuat QRIS dinamis. Nominal yang harus
 *   dibayar = `amount` + kode unik acak (Rp1–20) → `total_amount`.
 * - Pembayaran dideteksi dari notifikasi aplikasi merchant di HP Android pemilik toko,
 *   lalu dikirim sebagai webhook bertanda tangan HMAC. Tidak ada API cek status, jadi
 *   rekonsiliasi pembayaran yang tidak ter-webhook dilakukan manual oleh admin.
 * - Create TIDAK diulang otomatis: request ganda bisa membuat dua tagihan.
 */

export const QRISGATE_DEFAULT_URL = "https://qrisgate.web.id";
const TIMEOUT_MS = 15_000;

const money = z.union([z.number().int(), z.string().regex(/^\d+$/)]).transform((v) => BigInt(v));

const created = z
  .object({
    transaction_id: z.union([z.string().min(1), z.number()]).transform(String),
    base_amount: money.optional(),
    unique_code: money.optional(),
    total_amount: money,
    qr_string: z.string().min(10),
    checkout_url: z.string().url().nullish(),
    expires_at: z.string().min(1),
  })
  .loose();

const webhookBody = z
  .object({
    event: z.string().optional(),
    transaction_id: z.union([z.string().min(1), z.number()]).transform(String),
    external_order_id: z.string().nullish(),
    total_amount: money.nullish(),
    paid_at: z.string().nullish(),
  })
  .loose();

const EVENT_MAP: Record<string, PaymentEventType> = {
  "payment.paid": "paid",
  "payment.expired": "expired",
  "payment.cancelled": "cancelled",
  "payment.canceled": "cancelled",
};

export type QrisGateOptions = {
  apiKey: string;
  webhookSecret: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  onApiLog?: (entry: {
    action: string;
    url: string;
    statusCode: number | null;
    durationMs: number;
    error: string | null;
    responseSummary: unknown;
  }) => void | Promise<void>;
};

export class QrisGateAdapter implements PaymentAdapter {
  readonly code = "qrisgate";
  readonly name = "QRISGate";
  readonly method = "QRIS" as const;
  readonly supportsStatusCheck = false;
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly webhookSecret: string;
  private readonly fetchImpl: typeof fetch;
  private readonly onApiLog?: QrisGateOptions["onApiLog"];

  constructor(opts: QrisGateOptions) {
    if (!opts.apiKey) throw new Error("QRISGATE_API_KEY kosong");
    if (!opts.webhookSecret) throw new Error("QRISGATE_WEBHOOK_SECRET kosong");
    this.apiKey = opts.apiKey;
    this.webhookSecret = opts.webhookSecret;
    this.baseUrl = (opts.baseUrl ?? QRISGATE_DEFAULT_URL).replace(/\/+$/, "");
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.onApiLog = opts.onApiLog;
  }

  async createQris(input: CreateQrisInput): Promise<CreatedQris> {
    const url = `${this.baseUrl}/api/v1/transactions`;
    const started = Date.now();
    let statusCode: number | null = null;
    let summary: unknown = null;
    let error: string | null = null;
    try {
      const res = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          external_order_id: input.reference,
          amount: Number(input.amount),
          customer_name: input.customerName.slice(0, 100),
          return_url: input.returnUrl,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      statusCode = res.status;
      const text = await res.text();
      let body: unknown = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = null;
      }
      if (!res.ok) {
        const msg = messageOf(body) ?? `HTTP ${res.status}`;
        summary = { error: msg };
        throw new PaymentProviderError(`QRISGate menolak pembuatan QRIS: ${msg}`, { status: res.status });
      }
      const data = (
        body && typeof body === "object" && "data" in body ? (body as { data: unknown }).data : body
      ) as unknown;
      const parsed = created.safeParse(data);
      if (!parsed.success) {
        summary = { invalid: true };
        throw new PaymentProviderError("Respons QRISGate tidak dikenali", { status: res.status });
      }
      const d = parsed.data;
      const expiresAt = new Date(d.expires_at);
      if (Number.isNaN(expiresAt.getTime())) {
        throw new PaymentProviderError("expires_at QRISGate tidak valid", { status: res.status });
      }
      // Nominal dasar harus sama dengan yang diminta; selisih total hanya boleh kode unik kecil.
      const base = d.base_amount ?? input.amount;
      const unique = d.unique_code ?? d.total_amount - base;
      if (base !== input.amount || unique < 0n || unique > 1_000n || base + unique !== d.total_amount) {
        throw new PaymentProviderError("Nominal dari QRISGate tidak sesuai permintaan", {
          status: res.status,
        });
      }
      summary = {
        transactionId: d.transaction_id,
        total: d.total_amount.toString(),
        expiresAt: d.expires_at,
      };
      return {
        providerReference: d.transaction_id,
        baseAmount: base,
        uniqueCode: unique,
        totalAmount: d.total_amount,
        qrString: d.qr_string,
        checkoutUrl: d.checkout_url ?? null,
        expiresAt,
      };
    } catch (err) {
      unstable_rethrow(err);
      error = err instanceof Error ? err.message : String(err);
      if (err instanceof PaymentProviderError) throw err;
      throw new PaymentProviderError(
        err instanceof Error && err.name === "TimeoutError"
          ? "QRISGate tidak merespons"
          : "Gagal menghubungi QRISGate",
        { status: statusCode },
      );
    } finally {
      await this.onApiLog?.({
        action: "create_transaction",
        url,
        statusCode,
        durationMs: Date.now() - started,
        error,
        responseSummary: summary,
      });
    }
  }

  verifyWebhook(rawBody: string, headers: Headers, nowMs = Date.now()): VerifyResult {
    const sig = verifySignature({
      secret: this.webhookSecret,
      timestamp: headers.get("x-qrisgate-timestamp"),
      signature: headers.get("x-qrisgate-signature"),
      rawBody,
      nowMs,
    });
    if (!sig.ok) return { ok: false, status: 401, reason: sig.reason };

    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return { ok: false, status: 400, reason: "body bukan JSON" };
    }
    const parsed = webhookBody.safeParse(json);
    if (!parsed.success) return { ok: false, status: 400, reason: "payload tidak dikenali" };
    const b = parsed.data;
    const eventName = (headers.get("x-qrisgate-event") ?? b.event ?? "").trim();
    const deliveryId = headers.get("x-qrisgate-delivery-id")?.trim();
    const paidAt = b.paid_at ? new Date(b.paid_at) : null;
    return {
      ok: true,
      event: {
        // Delivery-Id adalah kunci idempotensi resmi; fallback ke event+transaksi.
        eventId: (deliveryId || `${eventName}:${b.transaction_id}`).slice(0, 200),
        type: EVENT_MAP[eventName] ?? "other",
        providerReference: b.transaction_id,
        reference: b.external_order_id ?? null,
        amount: b.total_amount ?? null,
        paidAt: paidAt && !Number.isNaN(paidAt.getTime()) ? paidAt : null,
        payload: json as Record<string, unknown>,
      },
    };
  }
}

function messageOf(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const o = body as Record<string, unknown>;
  const m = o.message ?? o.error ?? (o.errors && JSON.stringify(o.errors));
  return typeof m === "string" ? m.slice(0, 200) : null;
}

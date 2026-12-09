import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { getLogger } from "@/server/observability/logger";
import { MockPaymentAdapter } from "./mock";
import { QrisGateAdapter } from "./qrisgate";
import type { PaymentAdapter } from "./types";

const log = getLogger({ module: "payment" });

/**
 * Gateway QRIS yang aktif:
 * - QRISGate bila `QRISGATE_API_KEY` dan `QRISGATE_WEBHOOK_SECRET` terpasang.
 * - Gateway tiruan HANYA di development: Preview memakai database production, jadi
 *   pembayaran palsu tidak boleh bisa menambah saldo dari sana.
 * - Selain itu null → deposit QRIS nonaktif.
 *
 * Binance Pay & crypto (PRD 7.3–7.4) sengaja belum didaftarkan: feature flag OFF sampai
 * jalur merchant yang sah untuk Indonesia terkonfirmasi.
 */
export function getPaymentAdapter(opts: { requestId?: string } = {}): PaymentAdapter | null {
  const e = env();
  if (e.QRISGATE_API_KEY && e.QRISGATE_WEBHOOK_SECRET) {
    return new QrisGateAdapter({
      apiKey: e.QRISGATE_API_KEY,
      webhookSecret: e.QRISGATE_WEBHOOK_SECRET,
      baseUrl: e.QRISGATE_BASE_URL,
      onApiLog: async (entry) => {
        try {
          await db.apiLog.create({
            data: {
              requestId: opts.requestId,
              service: "qrisgate",
              action: entry.action,
              method: "POST",
              url: entry.url,
              statusCode: entry.statusCode,
              durationMs: entry.durationMs,
              responseBody: (entry.responseSummary ?? undefined) as Prisma.InputJsonValue | undefined,
              error: entry.error?.slice(0, 500),
            },
          });
        } catch (error) {
          log.warn({ err: error }, "gagal menulis ApiLog qrisgate");
        }
      },
    });
  }
  if (e.APP_ENV === "development") return new MockPaymentAdapter();
  return null;
}

/** Adapter untuk kode provider tertentu (mis. dari URL webhook), atau null. */
export function getPaymentAdapterByCode(code: string): PaymentAdapter | null {
  const adapter = getPaymentAdapter();
  return adapter?.code === code ? adapter : null;
}

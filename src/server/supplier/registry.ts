import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { getLogger } from "@/server/observability/logger";
import { redact } from "@/server/observability/redact";
import { HStockPlusAdapter, type ApiLogEntry } from "./hstockplus";
import { MockSupplierAdapter } from "./mock";
import type { SupplierAdapter } from "./types";

const log = getLogger({ module: "supplier" });

/** Catat request supplier ke ApiLog (tanpa API key). Kegagalan mencatat tidak menggagalkan request. */
async function writeApiLog(service: string, entry: ApiLogEntry, requestId?: string) {
  try {
    await db.apiLog.create({
      data: {
        requestId,
        service,
        action: entry.action,
        method: "POST",
        url: entry.url,
        statusCode: entry.statusCode,
        durationMs: entry.durationMs,
        requestBody: redact(entry.requestBody) as Prisma.InputJsonValue,
        responseBody: (entry.responseSummary ?? undefined) as Prisma.InputJsonValue | undefined,
        error: entry.error?.slice(0, 500),
      },
    });
  } catch (error) {
    log.warn({ err: error, action: entry.action }, "gagal menulis ApiLog");
  }
}

/**
 * Adapter supplier yang aktif:
 * - HStockPlus bila `HSTOCKPLUS_API_KEY` terpasang (data nyata; produk baru tetap masuk
 *   sebagai DRAFT dan tidak tampil sebelum dikurasi).
 * - Adapter mock HANYA di development tanpa key: Preview memakai database production,
 *   jadi data contoh tidak boleh ditulis dari sana.
 */
export function getSupplierAdapter(opts: { requestId?: string } = {}): SupplierAdapter | null {
  const e = env();
  if (e.HSTOCKPLUS_API_KEY) {
    return new HStockPlusAdapter({
      apiKey: e.HSTOCKPLUS_API_KEY,
      baseUrl: e.HSTOCKPLUS_BASE_URL,
      onApiLog: (entry) => writeApiLog("hstockplus", entry, opts.requestId),
    });
  }
  if (e.APP_ENV === "development") return new MockSupplierAdapter();
  return null;
}

/** Adapter untuk kode supplier tertentu (mis. dari SupplierProduct), atau null. */
export function getSupplierAdapterByCode(code: string): SupplierAdapter | null {
  const adapter = getSupplierAdapter();
  return adapter?.code === code ? adapter : null;
}

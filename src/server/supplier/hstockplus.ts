import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { SupplierCatalogItem } from "@/server/catalog/sync-rules";
import {
  SupplierError,
  type CatalogPage,
  type PlacedSupplierOrder,
  type SupplierAdapter,
  type SupplierBalance,
  type SupplierOrderState,
  type SupplierOrderStatus,
  type SupplierStock,
} from "./types";

/**
 * Adapter HStockPlus (https://hstockplus.com/customer-api).
 *
 * - Satu endpoint, semua request POST form-encoded dengan `key` dan `action` di body.
 * - Batas laju: `products` 1/detik (burst 3); request yang dibatasi tetap HTTP 200 dengan
 *   `{"error":"Rate limit exceeded","retry_after_ms":N}`. Sekitar 20 penolakan per menit
 *   membuat key dijeda 60 detik, jadi adapter ini menjaga jarak antar-request sendiri.
 * - Harga (`rate`) dalam USD per unit.
 *
 * Katalog hanya memakai `products` (bukan SMM): produk SMM butuh link target dan alur
 * pemesanan berbeda, menyusul di fase pesanan.
 */

export const HSTOCKPLUS_DEFAULT_URL = "https://hstockplus.net/api/v2";
const PAGE_SIZE = 100;
const MIN_INTERVAL_MS = 1_100;
const TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const MAX_RETRY_WAIT_MS = 5_000;

const productRow = z
  .object({
    service: z.union([z.number().int(), z.string().regex(/^\d+$/)]),
    name: z.string().min(1),
    description: z.string().nullish(),
    category: z.string().nullish(),
    rate: z.union([z.string(), z.number()]).transform(String),
    min: z.coerce.number().int().nullish(),
    max: z.coerce.number().int().nullish(),
    stock: z.coerce.number().int().nullish(),
    autoDelivery: z.boolean().nullish(),
    entityType: z.string().nullish(),
    warrantyHours: z.coerce.number().int().nonnegative().nullish(),
  })
  .loose();

const inventoryResponse = z
  .object({
    stock: z.coerce.number().int().nullish(),
    available: z.boolean().nullish(),
    autoDelivery: z.boolean().nullish(),
  })
  .loose();

const productsResponse = z.object({
  products: z.array(z.unknown()),
  page: z.coerce.number().int().nullish(),
  total_pages: z.coerce.number().int().nullish(),
});

const addResponse = z
  .object({
    order: z.union([z.number().int(), z.string().regex(/^\d+$/)]).transform(String),
    charge: z.union([z.string(), z.number()]).transform(String).nullish(),
  })
  .loose();

const statusResponse = z
  .object({
    status: z.string(),
    remains: z.coerce.number().int().nullish(),
    accounts: z.array(z.unknown()).nullish(),
    files: z
      .array(
        z
          .object({
            id: z.union([z.string(), z.number()]).transform(String),
            name: z.string().nullish(),
            size: z.coerce.number().nullish(),
          })
          .loose(),
      )
      .nullish(),
  })
  .loose();

/** Status HStockPlus → status internal. Status tak dikenal dianggap masih diproses. */
export function normalizeOrderState(raw: string): SupplierOrderState {
  const s = raw.trim().toLowerCase();
  if (s === "completed" || s === "complete" || s === "success") return "completed";
  if (s === "partial") return "partial";
  if (s === "canceled" || s === "cancelled" || s === "refunded" || s === "failed") return "canceled";
  if (s === "pending") return "pending";
  return "processing";
}

/** Ringkasan status untuk ApiLog: TANPA isi akun/file (PRD 6.6). */
function summarizeStatus(json: unknown) {
  const o = (json ?? {}) as Record<string, unknown>;
  return {
    status: o.status,
    remains: o.remains,
    charge: o.charge,
    accounts: Array.isArray(o.accounts) ? o.accounts.length : 0,
    files: Array.isArray(o.files) ? o.files.length : 0,
  };
}

const balanceResponse = z.object({
  balance: z.union([z.string(), z.number()]).transform(String),
  currency: z.string(),
});

export type ApiLogEntry = {
  action: string;
  url: string;
  statusCode: number | null;
  durationMs: number;
  requestBody: Record<string, string>;
  responseSummary: unknown;
  error: string | null;
};

export type HStockPlusOptions = {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Dipanggil untuk setiap request (sudah tanpa API key). */
  onApiLog?: (entry: ApiLogEntry) => void | Promise<void>;
};

const RATE = /^\d+(\.\d+)?$/;

export function mapProduct(raw: unknown): SupplierCatalogItem | null {
  const parsed = productRow.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  if (p.entityType && p.entityType !== "product") return null;
  const rate = p.rate.trim();
  if (!RATE.test(rate)) return null;
  const stock = p.stock ?? 0;
  return {
    externalId: String(p.service),
    name: p.name.trim().slice(0, 200),
    description: p.description?.trim() || undefined,
    category: p.category?.trim() || undefined,
    price: rate,
    currency: "USD",
    minQty: p.min ?? undefined,
    maxQty: p.max ?? undefined,
    stock,
    // Produk tanpa pengiriman otomatis bisa makan waktu berjam-jam (dikirim manual oleh
    // penjual), jadi tidak dijual dulu sampai alur pesanan mendukungnya.
    available: stock > 0 && p.autoDelivery !== false,
    // Produk HStockPlus berupa akun/data login yang dikirim ke pembeli.
    deliveryType: "CREDENTIAL",
    warrantyHours: p.warrantyHours ?? null,
    instant: p.autoDelivery === true,
  };
}

export class HStockPlusAdapter implements SupplierAdapter {
  readonly code = "hstockplus";
  readonly name = "HStockPlus";
  readonly currency = "USD";
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly onApiLog?: HStockPlusOptions["onApiLog"];
  private lastRequestAt = Number.NEGATIVE_INFINITY;

  constructor(opts: HStockPlusOptions) {
    if (!opts.apiKey) throw new Error("HSTOCKPLUS_API_KEY kosong");
    this.apiKey = opts.apiKey;
    this.baseUrl = opts.baseUrl ?? HSTOCKPLUS_DEFAULT_URL;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = opts.now ?? Date.now;
    this.onApiLog = opts.onApiLog;
  }

  async listCatalog(cursor: string | null): Promise<CatalogPage> {
    const page = cursor && /^\d+$/.test(cursor) ? Number(cursor) : 1;
    const data = productsResponse.parse(
      await this.call("products", { page: String(page), limit: String(PAGE_SIZE), lang: "en" }, (json) => ({
        page: (json as { page?: unknown }).page,
        total_pages: (json as { total_pages?: unknown }).total_pages,
        count: Array.isArray((json as { products?: unknown }).products)
          ? (json as { products: unknown[] }).products.length
          : null,
      })),
    );
    const items = data.products.map(mapProduct).filter((v): v is SupplierCatalogItem => v !== null);
    const totalPages = data.total_pages ?? page;
    return { items, nextCursor: page < totalPages && data.products.length > 0 ? String(page + 1) : null };
  }

  /** Stok terkini satu produk (action `inventory`, tidak dibatasi laju oleh HStockPlus). */
  async getStock(externalId: string): Promise<SupplierStock> {
    if (!/^\d+$/.test(externalId)) throw new SupplierError("ID produk tidak valid", { retryable: false });
    const data = inventoryResponse.parse(
      await this.call("inventory", { service: externalId }, undefined, { logSuccess: false }),
    );
    const stock = Math.max(0, data.stock ?? 0);
    return { stock, available: stock > 0 && data.available !== false && data.autoDelivery !== false };
  }

  async getBalance(): Promise<SupplierBalance> {
    const data = balanceResponse.parse(await this.call("balance", {}));
    return { amount: data.balance, currency: data.currency };
  }

  /**
   * Buat pesanan (action `add`). Satu kali percobaan saja: error JSON dari supplier berarti
   * pasti gagal; timeout/putus/5xx berarti tidak pasti (UNKNOWN_OUTCOME) dan harus
   * direkonsiliasi, bukan diulang.
   */
  async placeOrder(input: { externalId: string; quantity: number }): Promise<PlacedSupplierOrder> {
    if (!/^\d+$/.test(input.externalId))
      throw new SupplierError("ID produk tidak valid", { retryable: false });
    if (!Number.isInteger(input.quantity) || input.quantity < 1)
      throw new SupplierError("Jumlah tidak valid", { retryable: false });
    let json: unknown;
    try {
      json = await this.call(
        "add",
        { service: input.externalId, quantity: String(input.quantity) },
        (j) => {
          const o = (j ?? {}) as Record<string, unknown>;
          return { order: o.order, charge: o.charge, entityType: o.entityType };
        },
        { maxAttempts: 1 },
      );
    } catch (error) {
      unstable_rethrow(error);
      if (
        error instanceof SupplierError &&
        !["API_ERROR", "AUTH", "RATE_LIMITED"].includes(error.options.code ?? "")
      ) {
        throw new SupplierError(`hasil pesanan tidak pasti: ${error.message}`, {
          retryable: false,
          status: error.options.status,
          code: "UNKNOWN_OUTCOME",
        });
      }
      throw error;
    }
    const parsed = addResponse.safeParse(json);
    if (!parsed.success) {
      // Supplier menjawab 200 tapi tanpa nomor pesanan: tidak bisa dipastikan.
      throw new SupplierError("respons pesanan tanpa nomor order", {
        retryable: false,
        code: "UNKNOWN_OUTCOME",
      });
    }
    return { externalOrderId: parsed.data.order, charge: parsed.data.charge ?? null };
  }

  async getOrderStatus(externalOrderId: string): Promise<SupplierOrderStatus> {
    if (!/^\d+$/.test(externalOrderId))
      throw new SupplierError("ID pesanan tidak valid", { retryable: false });
    const data = statusResponse.parse(await this.call("status", { order: externalOrderId }, summarizeStatus));
    return {
      state: normalizeOrderState(data.status),
      rawStatus: data.status.slice(0, 40),
      remains: data.remains ?? null,
      accounts: (data.accounts ?? [])
        .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
        .filter((a) => a.trim().length > 0),
      files: (data.files ?? []).map((f) => ({
        id: f.id,
        name: f.name ?? `file-${f.id}`,
        size: f.size ?? null,
      })),
    };
  }

  async downloadOrderFile(externalOrderId: string, fileId: string): Promise<Response> {
    if (!/^\d+$/.test(externalOrderId) || !/^[\w-]{1,64}$/.test(fileId))
      throw new SupplierError("ID tidak valid", { retryable: false });
    const res = await this.fetchImpl(this.baseUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        key: this.apiKey,
        action: "order_file",
        order: externalOrderId,
        file: fileId,
      }),
      signal: AbortSignal.timeout(60_000),
      cache: "no-store",
    });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || type.includes("json"))
      throw new SupplierError("file tidak tersedia", { retryable: false });
    return res;
  }

  private async throttle() {
    const wait = this.lastRequestAt + MIN_INTERVAL_MS - this.now();
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt = this.now();
  }

  /** Satu aksi API dengan timeout, retry terbatas, dan log tanpa API key. */
  private async call(
    action: string,
    params: Record<string, string>,
    summarize: (json: unknown) => unknown = (json) => json,
    opts: { logSuccess?: boolean; maxAttempts?: number } = {},
  ): Promise<unknown> {
    let lastError: SupplierError | null = null;
    const maxAttempts = opts.maxAttempts ?? MAX_ATTEMPTS;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await this.throttle();
      const started = this.now();
      let statusCode: number | null = null;
      let json: unknown = null;
      let error: SupplierError | null = null;
      try {
        const res = await this.fetchImpl(this.baseUrl, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
          body: new URLSearchParams({ key: this.apiKey, action, ...params }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
          cache: "no-store",
        });
        statusCode = res.status;
        const text = await res.text();
        try {
          json = JSON.parse(text);
        } catch {
          error = new SupplierError(`respons bukan JSON (HTTP ${res.status})`, {
            retryable: res.status >= 500,
            status: res.status,
          });
        }
        if (!error && res.status >= 500) {
          error = new SupplierError(`HTTP ${res.status}`, { retryable: true, status: res.status });
        } else if (!error && json && typeof json === "object" && "error" in json) {
          const message = String((json as { error: unknown }).error);
          const rateLimited = /rate limit/i.test(message);
          error = new SupplierError(message, {
            retryable: rateLimited,
            status: res.status,
            code: rateLimited ? "RATE_LIMITED" : message === "Invalid API key" ? "AUTH" : "API_ERROR",
          });
          if (rateLimited) {
            const retryAfter =
              Number((json as { retry_after_ms?: unknown }).retry_after_ms) || MIN_INTERVAL_MS;
            this.lastRequestAt = this.now() + Math.min(retryAfter, MAX_RETRY_WAIT_MS) - MIN_INTERVAL_MS;
          }
        } else if (!error && res.status >= 400) {
          error = new SupplierError(`HTTP ${res.status}`, { retryable: false, status: res.status });
        }
      } catch (e) {
        // Saat prerender selesai, Next.js sengaja menolak fetch yang masih berjalan. Itu
        // bukan kegagalan supplier: teruskan ke Next.js, jangan dicatat atau di-retry.
        unstable_rethrow(e);
        const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
        error = new SupplierError(timeout ? "timeout" : "gagal terhubung", {
          retryable: true,
          code: "NETWORK",
        });
      }

      // Request yang sering & tidak penting (cek stok) hanya dicatat bila gagal.
      if (error || opts.logSuccess !== false)
        await this.onApiLog?.({
          action,
          url: this.baseUrl,
          statusCode,
          durationMs: this.now() - started,
          requestBody: { action, ...params },
          responseSummary: error ? null : summarize(json),
          error: error ? error.message : null,
        });

      if (!error) return json;
      lastError = error;
      if (!error.options.retryable || attempt === maxAttempts) break;
      await this.sleep(Math.min(500 * 2 ** (attempt - 1), MAX_RETRY_WAIT_MS));
    }
    throw lastError ?? new SupplierError("gagal", { retryable: false });
  }
}

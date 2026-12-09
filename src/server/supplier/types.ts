import type { SupplierCatalogItem } from "@/server/catalog/sync-rules";

/**
 * Kontrak adapter supplier (PRD §11). Hanya HStockPlus yang aktif di MVP, tetapi semua
 * kode katalog/pesanan bergantung pada antarmuka ini, bukan pada API supplier tertentu.
 *
 * Aturan untuk implementasi:
 * - API key hanya di server, tidak pernah dikembalikan ke client atau dicatat.
 * - Setiap request memakai timeout, retry terbatas untuk error sementara, dan dicatat ke
 *   ApiLog dalam bentuk yang sudah di-redact.
 */
export type CatalogPage = {
  items: SupplierCatalogItem[];
  /** Cursor halaman berikutnya; null jika sudah habis. */
  nextCursor: string | null;
};

export type SupplierBalance = { amount: string; currency: string };

export type SupplierStock = { stock: number; available: boolean };

/** Status pesanan supplier yang sudah dinormalisasi. */
export type SupplierOrderState = "pending" | "processing" | "completed" | "partial" | "canceled";

export type SupplierOrderStatus = {
  state: SupplierOrderState;
  /** Status mentah dari supplier (untuk ditampilkan ke admin). */
  rawStatus: string;
  /** Unit yang belum diproses (dasar refund parsial). */
  remains: number | null;
  /** Data yang dikirim (mis. "user:pass" per akun). RAHASIA: jangan pernah dicatat. */
  accounts: string[];
  /** File hasil pesanan (diunduh lewat adapter). */
  files: Array<{ id: string; name: string; size: number | null }>;
};

export type PlacedSupplierOrder = { externalOrderId: string; charge: string | null };

export interface SupplierAdapter {
  /** Kode unik, sama dengan Supplier.code di database. */
  readonly code: string;
  readonly name: string;
  readonly baseUrl: string;
  /** Mata uang harga katalog supplier (butuh kurs ke IDR bila bukan IDR). */
  readonly currency: string;
  listCatalog(cursor: string | null): Promise<CatalogPage>;
  getBalance(): Promise<SupplierBalance>;
  /** Stok terkini satu produk; opsional (tidak semua supplier mendukung). */
  getStock?(externalId: string): Promise<SupplierStock>;
  /**
   * Buat pesanan. TIDAK BOLEH diulang otomatis: supplier tidak menyediakan kunci
   * idempotensi, jadi request yang mungkin sudah sampai harus dianggap "tidak diketahui".
   * Error dengan code "UNKNOWN_OUTCOME" = hasil tidak pasti (timeout/putus/5xx).
   */
  placeOrder?(input: { externalId: string; quantity: number }): Promise<PlacedSupplierOrder>;
  getOrderStatus?(externalOrderId: string): Promise<SupplierOrderStatus>;
  /** Unduh file hasil pesanan (ZIP). */
  downloadOrderFile?(externalOrderId: string, fileId: string): Promise<Response>;
}

export class SupplierError extends Error {
  constructor(
    message: string,
    readonly options: { retryable: boolean; status?: number; code?: string } = { retryable: false },
  ) {
    super(message);
    this.name = "SupplierError";
  }
}

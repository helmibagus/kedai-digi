import type { SupplierCatalogItem } from "@/lib/catalog/sync-rules";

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

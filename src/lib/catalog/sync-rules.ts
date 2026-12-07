import { createHash } from "node:crypto";
import {
  computeSellingPrice,
  needsRepriceReview,
  resolveRule,
  toIdr,
  type PricingConfig,
  type PricingRule,
} from "./pricing";

/**
 * Aturan sinkronisasi & kurasi katalog (PRD v1.4 §6.2, §6.8, §14). Modul murni: menerima
 * keadaan sekarang + data supplier, mengembalikan perubahan yang harus disimpan.
 * Adapter supplier (HStockPlus, dsb.) hanya bertugas menghasilkan `SupplierCatalogItem`.
 */

export type SupplierCatalogItem = {
  externalId: string;
  name: string;
  description?: string | null;
  category?: string | null;
  /** Harga per unit dari supplier, string desimal (tanpa kehilangan presisi). */
  price: string;
  currency: string;
  minQty?: number | null;
  maxQty?: number | null;
  stock?: number | null;
  available: boolean;
  /** Cara produk dikirim ke pembeli (default skema: SERVICE). */
  deliveryType?: "CODE" | "CREDENTIAL" | "LINK" | "SERVICE";
  /** Garansi dari supplier, dalam jam. */
  warrantyHours?: number | null;
  /** Dikirim otomatis/instan oleh supplier. */
  instant?: boolean;
};

export type ProductStatus = "DRAFT" | "APPROVED" | "REJECTED" | "INACTIVE";

export type ExistingState = {
  supplierProduct: { contentHash: string | null; costIdr: bigint | null } | null;
  product: {
    status: ProductStatus;
    sellingPrice: bigint;
    rule: PricingRule | null;
  } | null;
};

export type SyncContext = {
  categoryBlocked: boolean;
  categoryRule: PricingRule | null;
  /** Kurs ke IDR bila currency ≠ IDR (string desimal). */
  fxRate: string | null;
  config: PricingConfig;
};

export type SyncDecision = {
  contentHash: string;
  costIdr: bigint;
  /** Status produk setelah sinkronisasi. */
  status: ProductStatus;
  /** Harga jual yang tampil (harga lama dipertahankan bila menunggu review harga). */
  sellingPrice: bigint;
  /** Harga baru yang menunggu persetujuan admin (lonjakan > ambang). */
  pendingSellingPrice: bigint | null;
  reviewReason: string | null;
  isNew: boolean;
  /** Ringkasan untuk log & audit. */
  changes: string[];
};

export function contentHashOf(item: Pick<SupplierCatalogItem, "name" | "description" | "category">): string {
  const norm = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ");
  return createHash("sha256")
    .update(JSON.stringify([norm(item.name), norm(item.description), norm(item.category)]))
    .digest("hex");
}

export function decideSync(
  existing: ExistingState,
  item: SupplierCatalogItem,
  ctx: SyncContext,
): SyncDecision {
  const contentHash = contentHashOf(item);
  const costIdr = toIdr(item.price, item.currency, ctx.fxRate, ctx.config.fxBufferBps);
  const rule = resolveRule(existing.product?.rule, ctx.categoryRule, ctx.config, costIdr);
  const price = computeSellingPrice({ costIdr, rule, config: ctx.config });
  const changes: string[] = [];

  // ── Produk baru ─────────────────────────────────────────────
  if (!existing.product) {
    const status: ProductStatus = ctx.categoryBlocked ? "REJECTED" : "DRAFT";
    changes.push(ctx.categoryBlocked ? "baru, kategori diblokir" : "baru, menunggu kurasi");
    return {
      contentHash,
      costIdr,
      status,
      sellingPrice: price.sellingPrice,
      pendingSellingPrice: null,
      reviewReason: ctx.categoryBlocked
        ? "Kategori diblokir (blocklist)"
        : price.belowFloor
          ? "Produk baru; harga custom di bawah margin minimum"
          : "Produk baru dari supplier",
      isNew: true,
      changes,
    };
  }

  const prev = existing.product;
  let status = prev.status;
  let reviewReason: string | null = null;

  // ── Kategori diblokir: selalu REJECTED ──────────────────────
  if (ctx.categoryBlocked && status !== "REJECTED") {
    status = "REJECTED";
    reviewReason = "Kategori diblokir (blocklist)";
    changes.push("ditolak otomatis: kategori diblokir");
  }

  // ── Perubahan signifikan (nama/deskripsi/kategori) → kembali ke review ──
  const contentChanged =
    existing.supplierProduct?.contentHash != null && existing.supplierProduct.contentHash !== contentHash;
  if (contentChanged && status === "APPROVED") {
    status = "DRAFT";
    reviewReason = "Nama, deskripsi, atau kategori berubah di supplier";
    changes.push("kembali ke review: konten berubah");
  }

  // ── Harga ───────────────────────────────────────────────────
  let sellingPrice = price.sellingPrice;
  let pendingSellingPrice: bigint | null = null;
  const prevCost = existing.supplierProduct?.costIdr ?? null;

  if (prevCost !== costIdr) changes.push(`modal ${prevCost ?? "?"} → ${costIdr}`);

  // Review bila modal melonjak sejak sinkron terakhir, ATAU harga baru menyimpang dari harga
  // yang sedang tampil. Syarat kedua menjaga penahanan harga tetap berlaku di sinkron
  // berikutnya (saat modal tersimpan sudah sama dengan modal baru).
  if (
    status === "APPROVED" &&
    sellingPrice !== prev.sellingPrice &&
    (needsRepriceReview(prevCost, costIdr, ctx.config) ||
      needsRepriceReview(prev.sellingPrice, sellingPrice, ctx.config))
  ) {
    // Lonjakan > ambang: harga lama tetap tampil sampai admin menyetujui.
    pendingSellingPrice = sellingPrice;
    sellingPrice = prev.sellingPrice;
    reviewReason ??= "Harga supplier berubah lebih dari ambang review";
    changes.push(`harga baru ${pendingSellingPrice} menunggu review`);
  }

  // Harga tampil tidak boleh di bawah lantai (mis. modal naik tapi harga ditahan / CUSTOM).
  if (status === "APPROVED" && (price.belowFloor || sellingPrice < price.floor)) {
    status = "INACTIVE";
    reviewReason = "Harga jual di bawah modal + biaya + margin minimum";
    changes.push("dinonaktifkan: harga di bawah lantai");
  }

  if (sellingPrice !== prev.sellingPrice && pendingSellingPrice === null) {
    changes.push(`harga jual ${prev.sellingPrice} → ${sellingPrice}`);
  }

  return {
    contentHash,
    costIdr,
    status,
    sellingPrice,
    pendingSellingPrice,
    reviewReason,
    isNew: false,
    changes,
  };
}

/** Slug URL dari nama produk/kategori: "Netflix Premium 1 Bulan" → "netflix-premium-1-bulan". */
export function slugify(text: string, maxLength = 80): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " dan ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return slug || "produk";
}

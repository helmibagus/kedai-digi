import { randomUUID } from "node:crypto";
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getLogger } from "@/lib/observability/logger";
import type { SupplierAdapter } from "@/lib/supplier/types";
import type { PricingRule } from "./pricing";
import { getPricingConfig, latestFxRate } from "./settings";
import { cleanText, warrantyText } from "./present";
import { decideSync, slugify, type SupplierCatalogItem } from "./sync-rules";

const log = getLogger({ module: "catalog-sync" });

/**
 * Sinkronisasi katalog supplier → database (PRD §6.2, §6.8, §11, §12).
 *
 * Berjalan per batch: setiap pemanggilan memproses halaman sampai `timeBudgetMs` habis, lalu
 * menyimpan cursor di SiteSetting sehingga pemanggilan berikutnya (cron / tombol admin)
 * melanjutkan dari posisi terakhir. Aman dijalankan ulang (idempotent per item).
 */
export type SyncSummary = {
  processed: number;
  created: number;
  updated: number;
  statusChanged: number;
  pendingPriceReview: number;
  errors: number;
  done: boolean;
  nextCursor: string | null;
};

const cursorKey = (code: string) => `sync:catalog:cursor:${code}`;
const lockKey = (code: string) => `sync:catalog:lock:${code}`;

/** Sinkronisasi lain untuk supplier yang sama sedang berjalan. */
export class SyncInProgressError extends Error {
  constructor() {
    super("sinkronisasi lain sedang berjalan");
    this.name = "SyncInProgressError";
  }
}

/**
 * Kunci per supplier (lease) agar dua sinkronisasi tidak berjalan bersamaan dan berebut
 * jatah rate limit supplier. Atomik lewat INSERT … ON CONFLICT … WHERE; lease kedaluwarsa
 * sendiri bila proses mati di tengah jalan. Waktu dibandingkan memakai jam aplikasi,
 * bukan now() database, agar selisih jam server tidak memengaruhi kunci.
 */
async function acquireSyncLock(code: string, leaseMs: number): Promise<string | null> {
  const owner = randomUUID();
  const now = new Date();
  const value = JSON.stringify({ owner, until: new Date(now.getTime() + leaseMs).toISOString() });
  const rows = await db.$queryRaw<Array<{ key: string }>>`
    INSERT INTO "SiteSetting" ("key", "value", "updatedAt")
    VALUES (${lockKey(code)}, ${value}::jsonb, ${now})
    ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = EXCLUDED."updatedAt"
    WHERE ("SiteSetting"."value"->>'until')::timestamptz < ${now}
    RETURNING "key"`;
  return rows.length ? owner : null;
}

async function releaseSyncLock(code: string, owner: string) {
  await db.$executeRaw`
    DELETE FROM "SiteSetting" WHERE "key" = ${lockKey(code)} AND "value"->>'owner' = ${owner}`;
}

export async function syncCatalog(
  adapter: SupplierAdapter,
  options: { timeBudgetMs?: number; requestId?: string; actorId?: string | null } = {},
): Promise<SyncSummary> {
  const started = Date.now();
  const budget = options.timeBudgetMs ?? 45_000;
  // Lease menutup batas waktu fungsi (60 detik) plus cadangan.
  const lock = await acquireSyncLock(adapter.code, Math.max(budget + 30_000, 90_000));
  if (!lock) throw new SyncInProgressError();
  try {
    return await runSync(adapter, options, started, budget);
  } finally {
    await releaseSyncLock(adapter.code, lock).catch((error) =>
      log.warn({ err: error, supplier: adapter.code }, "gagal melepas kunci sinkronisasi"),
    );
  }
}

async function runSync(
  adapter: SupplierAdapter,
  options: { requestId?: string; actorId?: string | null },
  started: number,
  budget: number,
): Promise<SyncSummary> {
  const job = await db.jobRun.create({
    data: { job: `sync-products:${adapter.code}`, requestId: options.requestId },
  });

  const summary: SyncSummary = {
    processed: 0,
    created: 0,
    updated: 0,
    statusChanged: 0,
    pendingPriceReview: 0,
    errors: 0,
    done: false,
    nextCursor: null,
  };

  try {
    const supplier = await db.supplier.upsert({
      where: { code: adapter.code },
      create: { code: adapter.code, name: adapter.name, baseUrl: adapter.baseUrl },
      update: {},
    });
    const config = await getPricingConfig();
    const fxCache = new Map<string, string | null>();
    const cursorRow = await db.siteSetting.findUnique({ where: { key: cursorKey(adapter.code) } });
    let cursor = (cursorRow?.value as { cursor?: string | null } | null)?.cursor ?? null;

    do {
      const page = await adapter.listCatalog(cursor);
      for (const item of page.items) {
        try {
          const currency = item.currency.toUpperCase();
          if (!fxCache.has(currency)) fxCache.set(currency, await latestFxRate(currency));
          const result = await syncItem(
            supplier.id,
            item,
            config,
            fxCache.get(currency) ?? null,
            options.actorId ?? null,
          );
          summary.processed++;
          if (result === "skipped") continue;
          if (result.created) summary.created++;
          else summary.updated++;
          if (result.statusChanged) summary.statusChanged++;
          if (result.pendingPriceReview) summary.pendingPriceReview++;
        } catch (error) {
          summary.errors++;
          log.error({ externalId: item.externalId, error: (error as Error).message }, "gagal sinkron item");
        }
      }
      cursor = page.nextCursor;
      await db.siteSetting.upsert({
        where: { key: cursorKey(adapter.code) },
        create: { key: cursorKey(adapter.code), value: { cursor } },
        update: { value: { cursor } },
      });
    } while (cursor && Date.now() - started < budget);

    summary.done = cursor === null;
    summary.nextCursor = cursor;
    await db.jobRun.update({
      where: { id: job.id },
      data: {
        status: summary.errors ? "FAILED" : "SUCCEEDED",
        finishedAt: new Date(),
        itemCount: summary.processed,
        error: summary.errors ? `${summary.errors} item gagal` : null,
      },
    });
    log.info({ supplier: adapter.code, ...summary }, "sinkronisasi katalog selesai");
    return summary;
  } catch (error) {
    await db.jobRun.update({
      where: { id: job.id },
      data: { status: "FAILED", finishedAt: new Date(), error: (error as Error).message.slice(0, 500) },
    });
    throw error;
  }
}

type ItemResult = "skipped" | { created: boolean; statusChanged: boolean; pendingPriceReview: boolean };

async function syncItem(
  supplierId: string,
  item: SupplierCatalogItem,
  config: Awaited<ReturnType<typeof getPricingConfig>>,
  fxRate: string | null,
  actorId: string | null,
): Promise<ItemResult> {
  const existingSp = await db.supplierProduct.findUnique({
    where: { supplierId_externalId: { supplierId, externalId: item.externalId } },
    include: { product: { include: { category: true } } },
  });
  const category = item.category ? await ensureCategory(item.category) : null;
  const product = existingSp?.product ?? null;

  const productRule: PricingRule | null =
    product?.pricingMode && product.pricingValue !== null
      ? { mode: product.pricingMode, value: product.pricingValue }
      : null;
  const categoryRule: PricingRule | null =
    category?.pricingMode && category.pricingValue !== null
      ? { mode: category.pricingMode, value: category.pricingValue }
      : null;

  if (item.currency.toUpperCase() !== "IDR" && !fxRate) {
    log.warn({ externalId: item.externalId, currency: item.currency }, "kurs belum tersedia, item dilewati");
    return "skipped";
  }

  const decision = decideSync(
    {
      supplierProduct: existingSp
        ? { contentHash: existingSp.contentHash, costIdr: existingSp.costIdr }
        : null,
      product: product
        ? { status: product.status, sellingPrice: product.sellingPrice, rule: productRule }
        : null,
    },
    item,
    { categoryBlocked: category?.isBlocked ?? false, categoryRule, fxRate, config },
  );

  const now = new Date();
  const spData = {
    rawName: item.name,
    rawCategory: item.category ?? null,
    rawDescription: item.description ?? null,
    supplierPrice: item.price,
    supplierCurrency: item.currency.toUpperCase(),
    costIdr: decision.costIdr,
    stock: item.stock ?? null,
    minQty: item.minQty ?? null,
    maxQty: item.maxQty ?? null,
    contentHash: decision.contentHash,
    isAvailable: item.available,
    lastSyncedAt: now,
  } satisfies Prisma.SupplierProductUpdateInput;

  // Nama tersimpan sudah dinormalkan (tanpa emoji, huruf "fancy" jadi huruf biasa) agar
  // pencarian & slug bekerja; nama asli tetap di SupplierProduct.rawName.
  const displayName = (cleanText(item.name) || item.name).slice(0, 300);
  const minQty = Math.max(1, item.minQty ?? 1);
  const maxQty = Math.max(minQty, item.maxQty ?? minQty);
  // Data pengiriman & garansi berasal dari supplier, jadi selalu mengikuti sinkron terakhir.
  const supplierFacts = {
    ...(item.deliveryType ? { deliveryType: item.deliveryType } : {}),
    ...(item.warrantyHours !== undefined
      ? {
          warrantyDays: Math.floor((item.warrantyHours ?? 0) / 24),
          warrantyTerms: item.warrantyHours
            ? `Garansi ${warrantyText(item.warrantyHours)} sejak data dikirim. Laporkan lewat halaman pesanan bila data tidak bisa dipakai.`
            : null,
        }
      : {}),
    ...(item.instant !== undefined
      ? { estimatedTime: item.instant ? "Instan, otomatis setelah pembayaran" : null }
      : {}),
  } satisfies Prisma.ProductUpdateInput;

  return db.$transaction(async (tx) => {
    let productId: string;
    if (!product) {
      const created = await tx.product.create({
        data: {
          slug: await uniqueSlug(tx, displayName, item.externalId),
          name: displayName,
          description: item.description ?? null,
          categoryId: category?.id ?? null,
          sellingPrice: decision.sellingPrice,
          status: decision.status,
          reviewReason: decision.reviewReason,
          minQty,
          maxQty,
          ...supplierFacts,
        },
      });
      productId = created.id;
    } else {
      productId = product.id;
      await tx.product.update({
        where: { id: product.id },
        data: {
          status: decision.status,
          sellingPrice: decision.sellingPrice,
          pendingSellingPrice: decision.pendingSellingPrice,
          reviewReason: decision.reviewReason ?? product.reviewReason,
          // Konten mentah supplier hanya diterapkan otomatis selama produk belum dipublikasikan.
          ...(decision.status === "DRAFT"
            ? { name: displayName, description: item.description ?? null }
            : {}),
          categoryId: product.categoryId ?? category?.id ?? null,
          minQty,
          maxQty,
          ...supplierFacts,
        },
      });
    }

    if (existingSp) {
      await tx.supplierProduct.update({ where: { id: existingSp.id }, data: { ...spData, productId } });
    } else {
      await tx.supplierProduct.create({
        data: { ...spData, supplierId, externalId: item.externalId, productId },
      });
    }

    const costChanged = existingSp?.costIdr !== decision.costIdr;
    if (costChanged || !product) {
      await tx.priceHistory.create({
        data: {
          productId,
          supplierPrice: item.price,
          supplierCurrency: item.currency.toUpperCase(),
          exchangeRate: fxRate ?? "1",
          supplierPriceIdr: decision.costIdr,
          margin: decision.sellingPrice - decision.costIdr,
          sellingPrice: decision.sellingPrice,
          changedById: actorId,
          reason: decision.pendingSellingPrice ? "sync: menunggu review harga" : "sync",
        },
      });
    }

    const statusChanged = Boolean(product && product.status !== decision.status);
    if (statusChanged) {
      // Keputusan otomatis tetap tercatat di AuditLog (PRD 6.8).
      await tx.auditLog.create({
        data: {
          actorId: null,
          action: "catalog.product.auto_status",
          entityType: "Product",
          entityId: productId,
          before: { status: product!.status },
          after: { status: decision.status },
          reason: decision.reviewReason,
        },
      });
    }

    return {
      created: !product,
      statusChanged,
      pendingPriceReview: decision.pendingSellingPrice !== null,
    };
  });
}

async function ensureCategory(rawName: string) {
  const name = rawName.trim();
  const slug = slugify(name);
  return db.category.upsert({ where: { slug }, create: { slug, name }, update: {} });
}

async function uniqueSlug(tx: Prisma.TransactionClient, name: string, externalId: string): Promise<string> {
  const base = slugify(name);
  const taken = await tx.product.findUnique({ where: { slug: base }, select: { id: true } });
  return taken ? `${base}-${slugify(externalId, 20)}` : base;
}

/** Mulai ulang sinkronisasi dari halaman pertama. */
export async function resetSyncCursor(code: string) {
  await db.siteSetting.deleteMany({ where: { key: cursorKey(code) } });
}

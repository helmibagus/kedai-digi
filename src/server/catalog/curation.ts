import "server-only";
import { writeAuditLog } from "@/server/audit";
import type { PricingMode } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { priceFloor } from "./pricing";
import { getPricingConfig } from "./settings";

/**
 * Aksi kurasi admin (PRD 6.8). Setiap perubahan dicatat di AuditLog dalam transaksi
 * yang sama, dan memakai prasyarat status (updateMany + where) agar dua admin yang
 * menekan tombol bersamaan tidak saling menimpa.
 */

export type CurationResult = { changed: number; skipped: Array<{ id: string; reason: string }> };

const MAX_BATCH = 100;

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids)].slice(0, MAX_BATCH);
}

async function cheapestCost(productId: string): Promise<bigint | null> {
  const rows = await db.supplierProduct.findMany({
    where: { productId, isAvailable: true, costIdr: { not: null } },
    select: { costIdr: true },
    orderBy: { costIdr: "asc" },
    take: 1,
  });
  return rows[0]?.costIdr ?? null;
}

/** DRAFT/INACTIVE/REJECTED → APPROVED. Ditolak bila harga jual di bawah harga minimum. */
export async function approveProducts(ids: string[], actorId: string): Promise<CurationResult> {
  const config = await getPricingConfig();
  const result: CurationResult = { changed: 0, skipped: [] };
  for (const id of uniqueIds(ids)) {
    const product = await db.product.findUnique({
      where: { id },
      select: { id: true, status: true, sellingPrice: true, pendingSellingPrice: true },
    });
    if (!product) {
      result.skipped.push({ id, reason: "tidak ditemukan" });
      continue;
    }
    if (product.status === "APPROVED") {
      result.skipped.push({ id, reason: "sudah aktif" });
      continue;
    }
    const cost = await cheapestCost(id);
    if (cost !== null && product.sellingPrice < priceFloor(cost, config)) {
      result.skipped.push({ id, reason: "harga jual di bawah harga minimum" });
      continue;
    }
    const changed = await db.$transaction(async (tx) => {
      const { count } = await tx.product.updateMany({
        where: { id, status: product.status },
        data: { status: "APPROVED", reviewReason: null },
      });
      if (count) {
        await writeAuditLog({
          tx,
          actorId,
          action: "catalog.product.approve",
          entityType: "Product",
          entityId: id,
          before: { status: product.status },
          after: { status: "APPROVED" },
        });
      }
      return count;
    });
    if (changed) result.changed += 1;
    else result.skipped.push({ id, reason: "status berubah, muat ulang halaman" });
  }
  return result;
}

/** Ubah status ke REJECTED atau INACTIVE dengan alasan tertulis. */
export async function setProductsStatus(
  ids: string[],
  status: "REJECTED" | "INACTIVE",
  actorId: string,
  reason: string,
): Promise<CurationResult> {
  const result: CurationResult = { changed: 0, skipped: [] };
  for (const id of uniqueIds(ids)) {
    const changed = await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id }, select: { status: true } });
      if (!product || product.status === status) return 0;
      const { count } = await tx.product.updateMany({
        where: { id, status: product.status },
        data: { status, reviewReason: reason },
      });
      if (count) {
        await writeAuditLog({
          tx,
          actorId,
          action: status === "REJECTED" ? "catalog.product.reject" : "catalog.product.deactivate",
          entityType: "Product",
          entityId: id,
          before: { status: product.status },
          after: { status },
          reason,
        });
      }
      return count;
    });
    if (changed) result.changed += 1;
    else result.skipped.push({ id, reason: "tidak berubah" });
  }
  return result;
}

/** Setujui harga baru yang ditahan sinkronisasi (lonjakan > ambang review). */
export async function approvePendingPrice(id: string, actorId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id },
      select: { sellingPrice: true, pendingSellingPrice: true },
    });
    if (!product?.pendingSellingPrice) return false;
    const next = product.pendingSellingPrice;
    const { count } = await tx.product.updateMany({
      where: { id, pendingSellingPrice: next },
      data: { sellingPrice: next, pendingSellingPrice: null, reviewReason: null },
    });
    if (!count) return false;
    const sp = await tx.supplierProduct.findFirst({
      where: { productId: id, costIdr: { not: null } },
      orderBy: { costIdr: "asc" },
      select: { supplierPrice: true, supplierCurrency: true, costIdr: true },
    });
    if (sp?.costIdr != null) {
      await tx.priceHistory.create({
        data: {
          productId: id,
          supplierPrice: sp.supplierPrice,
          supplierCurrency: sp.supplierCurrency,
          exchangeRate: "1",
          supplierPriceIdr: sp.costIdr,
          margin: next - sp.costIdr,
          sellingPrice: next,
          changedById: actorId,
          reason: "admin: harga baru disetujui",
        },
      });
    }
    await writeAuditLog({
      tx,
      actorId,
      action: "catalog.product.price_approve",
      entityType: "Product",
      entityId: id,
      before: { sellingPrice: product.sellingPrice.toString() },
      after: { sellingPrice: next.toString() },
    });
    return true;
  });
}

/**
 * Tolak harga baru: harga lama dipertahankan dan produk dinonaktifkan sampai harga
 * supplier kembali wajar (menjual di harga lama bisa rugi bila modal sudah naik).
 */
export async function rejectPendingPrice(id: string, actorId: string, reason: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id },
      select: { status: true, pendingSellingPrice: true },
    });
    if (!product?.pendingSellingPrice) return false;
    const { count } = await tx.product.updateMany({
      where: { id, pendingSellingPrice: product.pendingSellingPrice },
      data: { pendingSellingPrice: null, status: "INACTIVE", reviewReason: reason },
    });
    if (!count) return false;
    await writeAuditLog({
      tx,
      actorId,
      action: "catalog.product.price_reject",
      entityType: "Product",
      entityId: id,
      before: { status: product.status, pendingSellingPrice: product.pendingSellingPrice.toString() },
      after: { status: "INACTIVE" },
      reason,
    });
    return true;
  });
}

export type CategoryPatch = {
  isActive?: boolean;
  isBlocked?: boolean;
  isFeatured?: boolean;
  pricingMode?: PricingMode | null;
  pricingValue?: bigint | null;
};

/**
 * Ubah pengaturan kategori. Memblokir kategori juga menolak semua produk di dalamnya
 * yang belum ditolak, agar tidak tampil di katalog (PRD 6.8).
 */
export async function updateCategory(id: string, patch: CategoryPatch, actorId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const before = await tx.category.findUnique({
      where: { id },
      select: { isActive: true, isBlocked: true, isFeatured: true, pricingMode: true, pricingValue: true },
    });
    if (!before) return false;
    await tx.category.update({ where: { id }, data: patch });
    let rejected = 0;
    if (patch.isBlocked && !before.isBlocked) {
      ({ count: rejected } = await tx.product.updateMany({
        where: { categoryId: id, status: { not: "REJECTED" } },
        data: { status: "REJECTED", reviewReason: "kategori diblokir" },
      }));
    }
    const show = (v: typeof before) => ({ ...v, pricingValue: v.pricingValue?.toString() ?? null });
    await writeAuditLog({
      tx,
      actorId,
      action: "catalog.category.update",
      entityType: "Category",
      entityId: id,
      before: show(before),
      after: { ...show({ ...before, ...patch }), productsRejected: rejected },
    });
    return true;
  });
}

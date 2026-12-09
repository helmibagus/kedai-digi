import "server-only";
import type { Prisma, ProductStatus } from "@/generated/prisma/client";
import { db } from "@/server/db";

/** Data admin tidak di-cache: admin harus selalu melihat keadaan terbaru. */

export const ADMIN_FILTERS = ["DRAFT", "harga", "APPROVED", "INACTIVE", "REJECTED"] as const;
export type AdminFilter = (typeof ADMIN_FILTERS)[number];
export const ADMIN_PAGE_SIZE = 50;

export function parseAdminFilter(v: unknown): AdminFilter {
  return typeof v === "string" && (ADMIN_FILTERS as readonly string[]).includes(v)
    ? (v as AdminFilter)
    : "DRAFT";
}

/** Bisa dijual: ada stok di supplier dan dikirim otomatis (lihat mapProduct). */
const SELLABLE: Prisma.ProductWhereInput = { supplierProducts: { some: { isAvailable: true } } };

function whereFor(filter: AdminFilter, q?: string, sellableOnly = false): Prisma.ProductWhereInput {
  const status: Prisma.ProductWhereInput =
    filter === "harga" ? { pendingSellingPrice: { not: null } } : { status: filter as ProductStatus };
  const base: Prisma.ProductWhereInput = sellableOnly ? { AND: [status, SELLABLE] } : status;
  const term = q?.trim().slice(0, 80);
  return term
    ? {
        AND: [
          base,
          {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              { supplierProducts: { some: { externalId: term } } },
            ],
          },
        ],
      }
    : base;
}

export async function adminProductCounts(): Promise<Record<AdminFilter, number>> {
  const [byStatus, pending] = await Promise.all([
    db.product.groupBy({ by: ["status"], _count: { _all: true } }),
    db.product.count({ where: { pendingSellingPrice: { not: null } } }),
  ]);
  const get = (s: ProductStatus) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  return {
    DRAFT: get("DRAFT"),
    harga: pending,
    APPROVED: get("APPROVED"),
    INACTIVE: get("INACTIVE"),
    REJECTED: get("REJECTED"),
  };
}

export async function listAdminProducts(params: {
  filter: AdminFilter;
  q?: string;
  page: number;
  sellableOnly?: boolean;
}) {
  const where = whereFor(params.filter, params.q, params.sellableOnly);
  const page = Math.max(1, Math.min(params.page, 1000));
  const [items, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        slug: true,
        name: true,
        status: true,
        sellingPrice: true,
        pendingSellingPrice: true,
        reviewReason: true,
        contentSource: true,
        updatedAt: true,
        category: { select: { name: true, isBlocked: true } },
        supplierProducts: {
          select: {
            externalId: true,
            costIdr: true,
            supplierPrice: true,
            supplierCurrency: true,
            isAvailable: true,
            supplier: { select: { code: true } },
          },
          orderBy: { costIdr: "asc" },
          take: 1,
        },
      },
    }),
    db.product.count({ where }),
  ]);
  const hidden = params.sellableOnly
    ? (await db.product.count({ where: whereFor(params.filter, params.q) })) - total
    : 0;
  return { items, total, hidden, page, pageCount: Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE)) };
}

export async function listAdminCategories() {
  const rows = await db.category.findMany({
    orderBy: [{ isBlocked: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      isActive: true,
      isBlocked: true,
      isFeatured: true,
      pricingMode: true,
      pricingValue: true,
      _count: { select: { products: true } },
    },
  });
  return rows.map(({ _count, ...c }) => ({ ...c, productCount: _count.products }));
}

export async function lastSyncRun() {
  return db.jobRun.findFirst({
    where: { job: { startsWith: "sync-products:" } },
    orderBy: { startedAt: "desc" },
    select: { job: true, status: true, startedAt: true, finishedAt: true, itemCount: true, error: true },
  });
}

/** Produk untuk halaman edit konten admin, beserta data mentah supplier pertama. */
export function getProductForEdit(id: string) {
  return db.product.findUnique({
    where: { id },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      highlights: true,
      contentSource: true,
      localizedAt: true,
      status: true,
      sellingPrice: true,
      reviewReason: true,
      category: { select: { name: true } },
      supplierProducts: {
        select: {
          rawName: true,
          rawDescription: true,
          externalId: true,
          supplier: { select: { code: true } },
        },
        take: 1,
      },
    },
  });
}

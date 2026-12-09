import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

/**
 * Kueri katalog publik. Hanya produk APPROVED yang tersedia di supplier dan tidak berada di
 * kategori yang diblokir yang tampil. Harga supplier TIDAK pernah ikut dikembalikan (PRD 6.2).
 *
 * Hasil di-cache dengan tag `catalog`; sinkronisasi & kurasi memanggil `revalidateCatalog()`.
 */
export const CATALOG_TAG = "catalog";

export const SORTS = ["populer", "terbaru", "termurah", "termahal"] as const;
export type CatalogSort = (typeof SORTS)[number];

export const PAGE_SIZE = 24;

/**
 * Produk yang punya halaman publik: disetujui & kategorinya aktif. Produk yang stoknya habis
 * di supplier TETAP punya halaman (status "Stok habis"), bukan 404 (PRD 17).
 */
export const visibleWhere: Prisma.ProductWhereInput = {
  status: "APPROVED",
  OR: [{ categoryId: null }, { category: { isBlocked: false, isActive: true } }],
};

/** Produk yang tampil di daftar & boleh dibeli: terlihat + ada sumber supplier yang tersedia. */
export const publicWhere: Prisma.ProductWhereInput = {
  ...visibleWhere,
  supplierProducts: { some: { isAvailable: true } },
};

const cardSelect = {
  id: true,
  slug: true,
  name: true,
  sellingPrice: true,
  imageUrl: true,
  isFeatured: true,
  soldCount: true,
  category: { select: { slug: true, name: true } },
  deliveryType: true,
  estimatedTime: true,
  highlights: true,
  // Stok dari sinkron terakhir (supplier termurah yang tersedia).
  supplierProducts: {
    where: { isAvailable: true },
    select: { stock: true },
    orderBy: { costIdr: "asc" },
    take: 1,
  },
} satisfies Prisma.ProductSelect;

export type ProductCardData = Prisma.ProductGetPayload<{ select: typeof cardSelect }>;

const ORDER: Record<CatalogSort, Prisma.ProductOrderByWithRelationInput[]> = {
  populer: [{ isFeatured: "desc" }, { soldCount: "desc" }, { name: "asc" }],
  terbaru: [{ createdAt: "desc" }],
  termurah: [{ sellingPrice: "asc" }, { name: "asc" }],
  termahal: [{ sellingPrice: "desc" }, { name: "asc" }],
};

export async function listPublicProducts(params: {
  q?: string;
  category?: string;
  sort?: CatalogSort;
  page?: number;
}) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const q = params.q?.trim().slice(0, 80);
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const where: Prisma.ProductWhereInput = {
    AND: [
      publicWhere,
      params.category ? { category: { slug: params.category } } : {},
      q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { category: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {},
    ],
  };
  const [items, total] = await Promise.all([
    db.product.findMany({
      where,
      select: cardSelect,
      orderBy: ORDER[params.sort ?? "populer"],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.product.count({ where }),
  ]);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getHomeSections() {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const [popular, newest, categories] = await Promise.all([
    db.product.findMany({ where: publicWhere, select: cardSelect, orderBy: ORDER.populer, take: 8 }),
    db.product.findMany({ where: publicWhere, select: cardSelect, orderBy: ORDER.terbaru, take: 16 }),
    listPublicCategoriesUncached(),
  ]);
  // Kategori unggulan dulu, lalu sisanya; "Baru masuk" tidak mengulang produk "Paling laris".
  const ordered = [...categories.filter((c) => c.isFeatured), ...categories.filter((c) => !c.isFeatured)];
  const popularIds = new Set(popular.map((p) => p.id));
  return {
    popular,
    newest: newest.filter((p) => !popularIds.has(p.id)).slice(0, 8),
    categories: ordered.slice(0, 10),
  };
}

async function listPublicCategoriesUncached() {
  const rows = await db.category.findMany({
    where: { isActive: true, isBlocked: false, products: { some: publicWhere } },
    select: {
      slug: true,
      name: true,
      description: true,
      isFeatured: true,
      sortOrder: true,
      _count: { select: { products: { where: publicWhere } } },
    },
    orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map(({ _count, ...c }) => ({ ...c, productCount: _count.products }));
}

export async function listPublicCategories() {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return listPublicCategoriesUncached();
}

export async function getPublicCategory(slug: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return db.category.findFirst({
    where: { slug, isActive: true, isBlocked: false },
    select: { slug: true, name: true, description: true, metaTitle: true, metaDescription: true },
  });
}

export async function getPublicProduct(slug: string) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return db.product.findFirst({
    where: { AND: [visibleWhere, { slug }] },
    select: {
      ...cardSelect,
      description: true,
      instructions: true,
      deliveryType: true,
      minQty: true,
      maxQty: true,
      warrantyDays: true,
      warrantyTerms: true,
      estimatedTime: true,
      metaTitle: true,
      metaDescription: true,
      updatedAt: true,
      // Sumber tersedia termurah; bila tidak ada yang tersedia, sumber apa pun (untuk status habis).
      supplierProducts: {
        select: {
          externalId: true,
          stock: true,
          isAvailable: true,
          lastSyncedAt: true,
          supplier: { select: { code: true } },
        },
        orderBy: [{ isAvailable: "desc" }, { costIdr: "asc" }],
        take: 1,
      },
    },
  });
}

export async function listSitemapEntries() {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const [products, categories] = await Promise.all([
    db.product.findMany({ where: visibleWhere, select: { slug: true, updatedAt: true }, take: 45_000 }),
    listPublicCategoriesUncached(),
  ]);
  return { products, categories };
}

export function parseSort(value: unknown): CatalogSort {
  return typeof value === "string" && (SORTS as readonly string[]).includes(value)
    ? (value as CatalogSort)
    : "populer";
}

/** Produk lain di kategori yang sama (paling laris dulu), untuk halaman produk. */
export async function listRelatedProducts(categorySlug: string, excludeSlug: string, take = 4) {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return db.product.findMany({
    where: { ...publicWhere, category: { slug: categorySlug }, slug: { not: excludeSlug } },
    select: cardSelect,
    orderBy: ORDER.populer,
    take,
  });
}

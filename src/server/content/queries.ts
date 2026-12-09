import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { publicWhere } from "@/server/catalog/queries";
import { db } from "@/server/db";

/** Tag cache konten publik (blog & FAQ); di-revalidate saat admin menyimpan. */
export const CONTENT_TAG = "content";

/** Artikel tampil bila PUBLISHED, atau SCHEDULED yang waktunya sudah lewat. */
function liveWhere(now: Date): Prisma.BlogPostWhereInput {
  return { status: { in: ["PUBLISHED", "SCHEDULED"] }, publishedAt: { lte: now } };
}

export const BLOG_PAGE_SIZE = 12;

/**
 * Daftar artikel tayang. Di-cache beberapa menit; artikel terjadwal muncul paling lambat
 * satu masa cache setelah waktunya, atau langsung saat admin menyimpan (revalidateTag).
 */
export async function listPublishedPosts(rawPage: number) {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("minutes");
  const page = Math.max(1, Math.min(rawPage, 200));
  const where = liveWhere(new Date());
  const [items, total] = await Promise.all([
    db.blogPost.findMany({
      where,
      orderBy: { publishedAt: "desc" },
      skip: (page - 1) * BLOG_PAGE_SIZE,
      take: BLOG_PAGE_SIZE,
      select: { slug: true, title: true, excerpt: true, publishedAt: true },
    }),
    db.blogPost.count({ where }),
  ]);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / BLOG_PAGE_SIZE)) };
}

export async function getPublishedPost(slug: string) {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("minutes");
  return db.blogPost.findFirst({
    where: { slug, ...liveWhere(new Date()) },
    select: {
      slug: true,
      title: true,
      excerpt: true,
      body: true,
      publishedAt: true,
      updatedAt: true,
      metaTitle: true,
      metaDescription: true,
      canonicalUrl: true,
      author: { select: { name: true } },
    },
  });
}

/** Produk & kategori yang ditautkan artikel (internal linking blog → katalog, PRD 17). */
export async function getLinkedCatalog(links: { products: string[]; categories: string[] }) {
  const [products, categories] = await Promise.all([
    links.products.length
      ? db.product.findMany({
          where: { AND: [publicWhere, { slug: { in: links.products } }] },
          select: { slug: true, name: true, sellingPrice: true, category: { select: { name: true } } },
          take: 6,
        })
      : Promise.resolve([]),
    links.categories.length
      ? db.category.findMany({
          where: { slug: { in: links.categories }, isActive: true, isBlocked: false },
          select: { slug: true, name: true },
          take: 6,
        })
      : Promise.resolve([]),
  ]);
  return { products, categories };
}

export async function listPostsForSitemap() {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("hours");
  return db.blogPost.findMany({
    where: liveWhere(new Date()),
    select: { slug: true, updatedAt: true },
    take: 5000,
  });
}

export async function listPublishedFaq() {
  "use cache";
  cacheTag(CONTENT_TAG);
  cacheLife("hours");
  return db.faqItem.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, question: true, answer: true, group: true },
  });
}

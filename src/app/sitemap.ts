import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { publicSiteUrl } from "@/server/brand";
import { listSitemapEntries } from "@/server/catalog/queries";
import { listPostsForSitemap, listPublishedFaq } from "@/server/content/queries";

/**
 * Hanya halaman yang boleh diindeks. Halaman legal & info masih placeholder (noindex),
 * jadi belum dimasukkan; tambahkan begitu isinya final.
 */
const STATIC_PATHS = ["", "/produk", "/level", "/blog"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Dibaca saat request agar build tidak bergantung pada database.
  await connection();
  const base = publicSiteUrl();
  const [{ products, categories }, posts, faq] = await Promise.all([
    listSitemapEntries(),
    listPostsForSitemap(),
    listPublishedFaq(),
  ]);
  return [
    ...STATIC_PATHS.map((p) => ({ url: `${base}${p}` })),
    ...(faq.length ? [{ url: `${base}/faq` }] : []),
    ...posts.map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: p.updatedAt })),
    ...categories.map((c) => ({ url: `${base}/kategori/${c.slug}` })),
    ...products.map((p) => ({ url: `${base}/produk/${p.slug}`, lastModified: p.updatedAt })),
  ];
}

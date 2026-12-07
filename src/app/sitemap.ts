import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { publicSiteUrl } from "@/lib/brand";
import { listSitemapEntries } from "@/lib/catalog/queries";

const STATIC_PATHS = [
  "",
  "/produk",
  "/tentang-kami",
  "/kontak",
  "/faq",
  "/syarat-ketentuan",
  "/kebijakan-privasi",
  "/kebijakan-refund",
  "/kebijakan-produk",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Dibaca saat request agar build tidak bergantung pada database.
  await connection();
  const base = publicSiteUrl();
  const { products, categories } = await listSitemapEntries();
  return [
    ...STATIC_PATHS.map((p) => ({ url: `${base}${p}` })),
    ...categories.map((c) => ({ url: `${base}/kategori/${c.slug}` })),
    ...products.map((p) => ({ url: `${base}/produk/${p.slug}`, lastModified: p.updatedAt })),
  ];
}

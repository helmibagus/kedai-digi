import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CatalogBrowser } from "@/components/catalog/catalog-browser";
import { ProductGridSkeleton } from "@/components/catalog/product-card";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { presentCategory } from "@/lib/catalog/present";
import { getPublicCategory, parseSort } from "@/lib/catalog/queries";

export async function generateMetadata({
  params,
  searchParams,
}: PageProps<"/kategori/[slug]">): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const category = await getPublicCategory(slug);
  if (!category) return { title: "Kategori tidak ditemukan", robots: { index: false } };
  return {
    title: category.metaTitle ?? `${presentCategory(category.name)} — harga final, proses otomatis`,
    description:
      category.metaDescription ??
      category.description ??
      `Beli ${presentCategory(category.name)} di Kedai Digi. Harga final, bayar pakai QRIS, diproses otomatis.`,
    alternates: { canonical: `/kategori/${category.slug}` },
    robots: sp.q || sp.hal || sp.urut ? { index: false, follow: true } : undefined,
  };
}

export default function CategoryPage({ params, searchParams }: PageProps<"/kategori/[slug]">) {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
        <Suspense fallback={<CategorySkeleton />}>
          <CategoryContent params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </Storefront>
  );
}

async function CategoryContent({
  params,
  searchParams,
}: Pick<PageProps<"/kategori/[slug]">, "params" | "searchParams">) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const category = await getPublicCategory(slug);
  if (!category) notFound();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return (
    <>
      <Breadcrumbs
        items={[
          { href: "/", label: "Beranda" },
          { href: "/produk", label: "Produk" },
          { label: presentCategory(category.name) },
        ]}
      />
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">{presentCategory(category.name)}</h1>
        {category.description ? (
          <p className="max-w-2xl text-body text-muted-foreground">{category.description}</p>
        ) : null}
      </div>
      <CatalogBrowser
        basePath={`/kategori/${category.slug}`}
        q={one(sp.q)}
        category={category.slug}
        sort={parseSort(one(sp.urut))}
        page={Number(one(sp.hal)) || 1}
        showCategoryFilter={false}
      />
    </>
  );
}

function CategorySkeleton() {
  return (
    <>
      <div className="h-4 w-48 animate-pulse rounded-sm bg-garis" />
      <div className="h-10 w-72 animate-pulse rounded-md bg-garis" />
      <ProductGridSkeleton />
    </>
  );
}

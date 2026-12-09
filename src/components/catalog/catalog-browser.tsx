import { PackageSearch } from "lucide-react";
import { presentProduct } from "@/server/catalog/present";
import { TrackEvent } from "@/components/analytics/track-event";
import Link from "next/link";
import { Pagination } from "@/components/catalog/pagination";
import { ProductGrid } from "@/components/catalog/product-card";
import { SearchBar } from "@/components/catalog/search-bar";
import { Button } from "@/components/ui/button";
import { presentCategory } from "@/server/catalog/present";
import { listPublicCategories, listPublicProducts, SORTS, type CatalogSort } from "@/server/catalog/queries";
import { cn } from "@/shared/utils";

const SORT_LABELS: Record<CatalogSort, string> = {
  populer: "Terpopuler",
  terbaru: "Terbaru",
  termurah: "Harga terendah",
  termahal: "Harga tertinggi",
};

/**
 * Daftar produk dengan pencarian, filter kategori, urutan, dan paginasi. Semua kontrol
 * berupa link/form GET sehingga berfungsi tanpa JavaScript dan bisa dibagikan.
 */
export async function CatalogBrowser({
  basePath,
  q,
  category,
  sort,
  page,
  showCategoryFilter = true,
}: {
  basePath: string;
  q?: string;
  category?: string;
  sort: CatalogSort;
  page: number;
  showCategoryFilter?: boolean;
}) {
  const [result, categories] = await Promise.all([
    listPublicProducts({ q, category, sort, page }),
    showCategoryFilter ? listPublicCategories() : Promise.resolve([]),
  ]);

  const href = (over: Partial<{ q: string; kategori: string; urut: CatalogSort; hal: number }>) => {
    const params = new URLSearchParams();
    const next = { q, kategori: category, urut: sort, hal: page, ...over };
    if (next.q) params.set("q", next.q);
    if (next.kategori && showCategoryFilter) params.set("kategori", next.kategori);
    if (next.urut && next.urut !== "populer") params.set("urut", next.urut);
    if (next.hal && next.hal > 1) params.set("hal", String(next.hal));
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  const chip = (active: boolean) =>
    cn(
      "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3 py-1.5 text-label",
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-border bg-card hover:bg-secondary",
    );

  return (
    <div className="flex flex-col gap-6">
      <SearchBar defaultValue={q} hidden={{ kategori: showCategoryFilter ? category : undefined }} />

      {showCategoryFilter && categories.length ? (
        <nav aria-label="Filter kategori" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-2">
            <li>
              <Link
                href={href({ kategori: "", hal: 1 })}
                className={chip(!category)}
                aria-current={!category ? "true" : undefined}
              >
                Semua
              </Link>
            </li>
            {categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={href({ kategori: c.slug, hal: 1 })}
                  className={chip(category === c.slug)}
                  aria-current={category === c.slug ? "true" : undefined}
                >
                  {presentCategory(c.name)}
                  <span className="ml-1.5 text-caption opacity-80">{c.productCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-label font-normal text-muted-foreground" aria-live="polite">
          {result.total} produk{q ? ` untuk “${q}”` : ""}
        </p>
        <nav aria-label="Urutkan" className="flex flex-wrap gap-1">
          {SORTS.map((s) => (
            <Link
              key={s}
              href={href({ urut: s, hal: 1 })}
              aria-current={sort === s ? "true" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-label",
                sort === s
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:bg-secondary",
              )}
            >
              {SORT_LABELS[s]}
            </Link>
          ))}
        </nav>
      </div>

      {result.items.length ? (
        <>
          <TrackEvent
            name="view_item_list"
            params={{
              item_list_name: q ? "Pencarian" : "Katalog",
              items: result.items.slice(0, 20).map((p) => ({
                item_id: p.slug,
                item_name: presentProduct(p).title,
                price: Number(p.sellingPrice),
              })),
            }}
          />
          <ProductGrid products={result.items} priorityCount={4} />
          <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(p) => href({ hal: p })} />
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card px-4 py-12 text-center">
          <PackageSearch aria-hidden="true" className="size-10 text-muted-foreground" />
          <p className="text-h3">{q ? "Produk tidak ditemukan" : "Belum ada produk di sini"}</p>
          <p className="max-w-md text-body text-muted-foreground">
            {q
              ? "Coba kata kunci lain, misalnya nama aplikasi atau game."
              : "Katalog sedang disiapkan. Cek lagi sebentar lagi, ya."}
          </p>
          {q || category ? (
            <Button asChild variant="outline">
              <Link href={basePath}>Lihat semua produk</Link>
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

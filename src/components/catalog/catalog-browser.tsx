import { LayoutGrid, PackageSearch } from "lucide-react";
import { presentProduct } from "@/server/catalog/present";
import { TrackEvent } from "@/components/analytics/track-event";
import Link from "next/link";
import { Pagination } from "@/components/catalog/pagination";
import { ProductGrid } from "@/components/catalog/product-card";
import { ProductLogo } from "@/components/catalog/product-logo";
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
      "inline-flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border py-1 pl-1.5 pr-3.5 text-label transition-colors",
      active
        ? "border-hijau-kedai bg-hijau-kedai text-putih"
        : "border-border bg-card hover:border-primary hover:text-primary",
    );

  return (
    <div className="flex flex-col gap-6">
      <SearchBar defaultValue={q} hidden={{ kategori: showCategoryFilter ? category : undefined }} />

      {showCategoryFilter && categories.length ? (
        <nav
          aria-label="Filter kategori"
          className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
        >
          <ul className="flex gap-2 lg:flex-wrap">
            <li>
              <Link
                href={href({ kategori: "", hal: 1 })}
                className={cn(chip(!category), "pl-3.5")}
                aria-current={!category ? "true" : undefined}
              >
                <LayoutGrid aria-hidden="true" className="size-4" />
                Semua
              </Link>
            </li>
            {categories.map((c) => {
              const on = category === c.slug;
              return (
                <li key={c.slug}>
                  <Link
                    href={href({ kategori: c.slug, hal: 1 })}
                    className={chip(on)}
                    aria-current={on ? "true" : undefined}
                  >
                    <ProductLogo category={c.name} size="xs" className="shadow-none" />
                    {presentCategory(c.name)}
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-caption tabular-nums",
                        on ? "bg-putih/20" : "bg-secondary text-secondary-foreground",
                      )}
                    >
                      {c.productCount}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-garis pt-5">
        <p className="text-body text-muted-foreground" aria-live="polite">
          <strong className="text-foreground tabular-nums">{result.total}</strong> produk
          {q ? (
            <>
              {" "}
              untuk <strong className="text-foreground">“{q}”</strong>
            </>
          ) : null}
        </p>
        <nav
          aria-label="Urutkan"
          className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
        >
          <ul className="inline-flex gap-1 rounded-full bg-card p-1 shadow-kartu ring-1 ring-border">
            {SORTS.map((s) => (
              <li key={s} className="shrink-0">
                <Link
                  href={href({ urut: s, hal: 1 })}
                  aria-current={sort === s ? "true" : undefined}
                  className={cn(
                    "inline-flex min-h-9 items-center whitespace-nowrap rounded-full px-3.5 text-label transition-colors",
                    sort === s
                      ? "bg-hijau-kedai text-putih"
                      : "text-muted-foreground hover:bg-secondary hover:text-hijau-kedai",
                  )}
                >
                  {SORT_LABELS[s]}
                </Link>
              </li>
            ))}
          </ul>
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
              ? "Coba kata kunci lain, misalnya Gmail, Telegram, atau Instagram."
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

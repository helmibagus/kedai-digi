import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LevelLadder } from "@/components/catalog/level-ladder";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalog/product-card";
import { ProductLogo } from "@/components/catalog/product-logo";
import { SearchBar } from "@/components/catalog/search-bar";
import { ShelfTabs } from "@/components/catalog/shelf-tabs";
import { JsonLd } from "@/components/seo/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getPublicLoyaltyConfig } from "@/server/account/loyalty";
import { isStaff } from "@/server/auth/permissions";
import { getCurrentUser } from "@/server/auth/session";
import { brandFor } from "@/server/catalog/brands";
import { presentCategory, presentName } from "@/server/catalog/present";
import { getHomeSections } from "@/server/catalog/queries";
import { organizationLd, websiteLd } from "@/server/seo/json-ld";
import { formatPercentBps, toLevelDto } from "@/shared/loyalty";

/**
 * Beranda (PRD 6.1). Hero: pencarian + jalan pintas kategori, dengan etalase logo merek di sisi
 * kanan (desktop) atau rel logo yang bisa digeser (HP). Bagian katalog & level dirender saat
 * request di dalam Suspense.
 */
const LANGKAH = ["Pilih produk", "Bayar saldo atau QRIS", "Data akun langsung muncul"];

export default function HomePage() {
  return (
    <>
      <JsonLd data={[organizationLd(), websiteLd()]} />
      <SiteHeader />
      <main id="konten" className="flex-1">
        <section className="relative overflow-hidden bg-hijau-kedai text-putih">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 pb-10 pt-12 sm:pb-20 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-14">
            <div className="flex min-w-0 flex-col gap-5 sm:gap-6">
              <h1 className="max-w-2xl text-[2.125rem] font-extrabold leading-[1.1] tracking-tight text-balance sm:text-display">
                Kedai produk digital, langsung jadi.
              </h1>
              <p className="max-w-xl text-body text-putih/90 sm:text-body-lg">
                Akun media sosial, email, dan layanan digital dengan harga final. Bayar pakai saldo atau QRIS
                langsung, data akun muncul di halaman pesananmu.
              </p>
              <div className="max-w-xl rounded-lg bg-card p-2 text-foreground shadow-angkat">
                <SearchBar size="lg" />
              </div>
              <Suspense fallback={<div className="h-11" aria-hidden="true" />}>
                <OftenBought />
              </Suspense>
              <Suspense fallback={<div className="h-28 lg:hidden" aria-hidden="true" />}>
                <BrandStrip />
              </Suspense>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
                <Button asChild size="lg" variant="accent" className="w-full sm:w-auto">
                  <Link href="/produk">Lihat semua produk</Link>
                </Button>
                <Suspense fallback={<span className="h-5 w-48" aria-hidden="true" />}>
                  <HeroAccountLink />
                </Suspense>
              </div>
            </div>

            <ol
              aria-label="Cara belanja"
              className="grid grid-cols-3 divide-x divide-putih/15 rounded-xl bg-hijau-tua/60 py-3 ring-1 ring-putih/10 lg:hidden"
            >
              {LANGKAH.map((l, i) => (
                <li key={l} className="flex flex-col items-center gap-1.5 px-2 text-center">
                  <span className="grid size-6 place-items-center rounded-full bg-kunyit text-caption font-bold text-tinta">
                    {i + 1}
                  </span>
                  <span className="text-caption font-semibold leading-snug text-putih/90">{l}</span>
                </li>
              ))}
            </ol>

            <div className="hidden lg:block">
              <Suspense fallback={<div className="aspect-[4/3] rounded-2xl bg-putih/5" aria-hidden="true" />}>
                <HeroShowcase />
              </Suspense>
            </div>
          </div>
        </section>

        <Suspense fallback={<HomeCatalogSkeleton />}>
          <HomeCatalog />
        </Suspense>

        <section aria-labelledby="faq-singkat">
          <div className="mx-auto max-w-3xl px-4 py-14 sm:py-20">
            <h2 id="faq-singkat" className="text-h2">
              Pertanyaan yang sering ditanyakan
            </h2>
            <div className="mt-6 flex flex-col gap-3">
              {FAQ.map(({ q, a }) => (
                <details
                  key={q}
                  className="kd-accordion group rounded-lg border border-border bg-card transition-colors open:border-primary"
                >
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-lg p-4 text-label marker:hidden hover:text-primary [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown
                      aria-hidden="true"
                      className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 group-open:text-primary"
                    />
                  </summary>
                  <p className="px-4 pb-4 text-body text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
            <Link href="/faq" className="mt-4 inline-flex text-label text-primary hover:underline">
              Lihat semua FAQ
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

const FAQ = [
  {
    q: "Bagaimana cara membayar?",
    a: "Isi saldo lewat QRIS, bisa discan dari aplikasi bank atau e-wallet apa pun. Setelah itu belanja dibayar pakai saldo. Harga yang tampil sudah final.",
  },
  {
    q: "Bagaimana level pembeli dihitung?",
    a: "Dari total belanja bersihmu: pesanan yang selesai dikurangi refund. Begitu melewati ambang sebuah level, diskonnya otomatis berlaku untuk semua produk di checkout berikutnya.",
  },
  {
    q: "Berapa lama pesanan diproses?",
    a: "Setelah dibayar, pesanan diteruskan otomatis ke penyedia. Kebanyakan produk selesai dalam beberapa menit; estimasi tertera di tiap produk.",
  },
  {
    q: "Bagaimana kalau pesanan gagal?",
    a: "Pesanan yang gagal diproses dikembalikan ke saldo sesuai Kebijakan Refund.",
  },
];

/** Tautan kedua di hero: tamu diajak daftar, pembeli yang login diarahkan ke levelnya. */
async function HeroAccountLink() {
  await connection();
  const user = await getCurrentUser().catch(() => null);
  const cls = "text-center text-label text-putih underline-offset-4 hover:underline sm:text-left";
  if (!user) {
    return (
      <Link href="/register" className={cls}>
        Belum punya akun? Daftar gratis
      </Link>
    );
  }
  return (
    <Link href={isStaff(user.role) ? "/admin" : "/level"} className={cls}>
      {isStaff(user.role) ? "Ke dashboard admin" : "Lihat level & diskonmu"}
    </Link>
  );
}

/** Kategori dari produk yang paling sering dibeli: jalan pintas di bawah kolom pencarian. */
async function OftenBought() {
  await connection();
  const { popular } = await getHomeSections();
  const seen = new Set<string>();
  const cats = popular
    .map((p) => p.category)
    .filter((c): c is NonNullable<typeof c> => Boolean(c) && !seen.has(c!.slug) && Boolean(seen.add(c!.slug)))
    .slice(0, 5);
  if (!cats.length) return null;
  return (
    <div className="hidden flex-wrap items-center gap-2 lg:flex">
      <span className="text-caption text-putih/75">Sering dibeli:</span>
      {cats.map((c) => (
        <Link
          key={c.slug}
          href={`/kategori/${c.slug}`}
          className="inline-flex min-h-10 items-center gap-2 rounded-full bg-putih/10 py-1 pl-1.5 pr-3.5 text-caption font-semibold ring-1 ring-putih/15 transition-colors hover:bg-putih/20"
        >
          <ProductLogo category={c.name} size="xs" className="shadow-none" />
          {presentCategory(c.name)}
        </Link>
      ))}
    </div>
  );
}

/**
 * Etalase di sisi kanan hero: dinding logo merek dari kategori yang benar-benar dijual
 * (bisa diklik), dengan struk contoh di depannya.
 */
async function HeroShowcase() {
  await connection();
  const { categories } = await getHomeSections();
  const tiles = brandFirst(categories).slice(0, 9);
  return (
    <ul className="grid grid-cols-3 gap-3" aria-label="Kategori di Kedai Digi">
      {tiles.map((c) => (
        <li key={c.slug}>
          <Link
            href={`/kategori/${c.slug}`}
            className="flex aspect-[5/4] flex-col items-center justify-center gap-2 rounded-2xl bg-putih/[0.07] p-3 ring-1 ring-putih/10 transition-colors hover:bg-putih/15"
          >
            <ProductLogo category={c.name} size="lg" />
            <span className="flex max-w-full flex-col items-center">
              <span className="max-w-full truncate text-label">{presentCategory(c.name)}</span>
              <span className="text-caption text-putih/60 tabular-nums">{c.productCount} produk</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** HP & tablet: semua kategori sebagai rel logo yang bisa digeser. */
async function BrandStrip() {
  await connection();
  const { categories } = await getHomeSections();
  if (!categories.length) return null;
  return (
    <ul
      aria-label="Kategori di Kedai Digi"
      className="-mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden"
    >
      {brandFirst(categories).map((c) => (
        <li key={c.slug} className="shrink-0 snap-start">
          <Link
            href={`/kategori/${c.slug}`}
            className="flex w-[5.5rem] flex-col items-center gap-1.5 rounded-2xl bg-putih/[0.07] px-2 py-3 ring-1 ring-putih/10 transition-colors active:bg-putih/15"
          >
            <ProductLogo category={c.name} size="md" />
            <span className="max-w-full truncate text-caption font-semibold">{presentCategory(c.name)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Kategori bermerek (punya logo) dulu, lalu yang produknya terbanyak. */
function brandFirst<T extends { name: string; productCount: number }>(categories: T[]): T[] {
  return [...categories].sort(
    (a, b) =>
      Number(Boolean(brandFor(b.name))) - Number(Boolean(brandFor(a.name))) ||
      b.productCount - a.productCount,
  );
}

async function HomeCatalog() {
  await connection();
  const [{ popular, newest, categories, byCategory }, loyalty] = await Promise.all([
    getHomeSections(),
    getPublicLoyaltyConfig(),
  ]);
  if (!popular.length && !newest.length) return null;
  const example = popular[0];
  return (
    <>
      {categories.length ? (
        <section aria-labelledby="kategori" className="mx-auto hidden max-w-6xl px-4 pt-14 lg:block">
          <h2 id="kategori" className="text-h2">
            Kategori
          </h2>
          <ul className="mt-5 flex flex-wrap gap-2">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/kategori/${c.slug}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-label transition-colors hover:border-primary hover:text-primary"
                >
                  {presentCategory(c.name)}
                  <span className="text-caption font-normal text-muted-foreground tabular-nums">
                    {c.productCount}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="rak" className="mx-auto max-w-6xl px-4 pt-14">
        <ShelfTabs
          title="Pilihan untukmu"
          titleId="rak"
          tabs={[
            ...(popular.length
              ? [
                  {
                    key: "laris",
                    label: "Paling laris",
                    href: "/produk",
                    content: <ProductGrid products={popular} layout="rail" />,
                  },
                ]
              : []),
            ...(newest.length
              ? [
                  {
                    key: "baru",
                    label: "Baru masuk",
                    href: "/produk?urut=terbaru",
                    content: <ProductGrid products={newest} layout="rail" />,
                  },
                ]
              : []),
            ...byCategory.map((c) => ({
              key: `k-${c.slug}`,
              label: presentCategory(c.name),
              href: `/kategori/${c.slug}`,
              content: <ProductGrid products={c.products} layout="rail" />,
            })),
          ]}
        />
      </section>

      {loyalty.enabled && loyalty.levels.length ? (
        <section id="level" aria-labelledby="level-judul" className="mx-auto max-w-6xl px-4 pt-20">
          <div className="flex max-w-2xl flex-col gap-2">
            <h2 id="level-judul" className="text-h2 text-balance">
              Makin sering belanja, makin murah
            </h2>
            <p className="text-body text-muted-foreground">
              Setiap pembeli punya level. Diskonnya berlaku untuk semua produk dan naik sampai{" "}
              {formatPercentBps(loyalty.levels.at(-1)!.discountBps)}. Pilih level untuk melihat harganya.
            </p>
          </div>
          <div className="mt-8">
            <LevelLadder
              levels={toLevelDto(loyalty.levels)}
              example={
                example
                  ? { name: presentName(example.name).title, price: example.sellingPrice.toString() }
                  : null
              }
            />
          </div>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-x-6">
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link href="/level">Lihat level pembeli</Link>
            </Button>
          </div>
        </section>
      ) : null}
    </>
  );
}

function HomeCatalogSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-14">
      <div className="mb-6 h-8 w-48 animate-pulse rounded-md bg-garis" />
      <ProductGridSkeleton count={4} />
    </div>
  );
}

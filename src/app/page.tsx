import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LevelLadder } from "@/components/catalog/level-ladder";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalog/product-card";
import { SearchBar } from "@/components/catalog/search-bar";
import { ShelfTabs } from "@/components/catalog/shelf-tabs";
import { JsonLd } from "@/components/seo/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getPublicLoyaltyConfig } from "@/server/account/loyalty";
import { presentCategory, presentName } from "@/server/catalog/present";
import { getHomeSections } from "@/server/catalog/queries";
import { organizationLd, websiteLd } from "@/server/seo/json-ld";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps, levelUnitPrice, toLevelDto, type LoyaltyLevel } from "@/shared/loyalty";

/**
 * Beranda (PRD 6.1). Hero: pencarian + produk yang sering dibeli, dengan struk contoh di sisi
 * kanan (cara belanja dalam bentuk yang dikenal pembeli). Bagian katalog & level dirender saat
 * request di dalam Suspense.
 */
const LANGKAH = ["Isi saldo via QRIS", "Pilih & bayar pakai saldo", "Data akun muncul di pesanan"];

export default function HomePage() {
  return (
    <>
      <JsonLd data={[organizationLd(), websiteLd()]} />
      <SiteHeader />
      <main id="konten" className="flex-1">
        <section className="relative overflow-hidden bg-hijau-kedai text-putih">
          <div
            aria-hidden="true"
            className="motif-tenda absolute inset-x-0 top-0 h-6 opacity-20 [--tenda-size:56px]"
          />
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-16 sm:pb-20 sm:pt-20 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <div className="flex flex-col gap-6">
              <h1 className="max-w-2xl text-h1 text-balance sm:text-display">
                Kedai produk digital, langsung jadi.
              </h1>
              <p className="max-w-xl text-body-lg text-putih/90">
                Akun digital, langganan aplikasi, dan kode digital dengan harga final. Isi saldo lewat QRIS dari
                bank atau e-wallet apa pun, data pesanan muncul di akunmu.
              </p>
              <div className="max-w-xl rounded-lg bg-card p-2 text-foreground shadow-angkat">
                <SearchBar size="lg" />
              </div>
              <Suspense fallback={<div className="h-11" aria-hidden="true" />}>
                <OftenBought />
              </Suspense>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <Button asChild size="lg" variant="accent">
                  <Link href="/produk">Lihat semua produk</Link>
                </Button>
                <Link href="/register" className="text-label text-putih underline-offset-4 hover:underline">
                  Belum punya akun? Daftar gratis
                </Link>
              </div>
            </div>

            <ol aria-label="Cara belanja" className="grid grid-cols-3 gap-2 sm:hidden">
              {LANGKAH.map((l, i) => (
                <li key={l} className="flex flex-col gap-1.5 rounded-lg bg-hijau-tua/70 p-3">
                  <span className="grid size-7 place-items-center rounded-full bg-kunyit text-caption font-bold text-tinta">
                    {i + 1}
                  </span>
                  <span className="text-caption font-semibold leading-snug">{l}</span>
                </li>
              ))}
            </ol>

            <div className="hidden justify-center sm:flex lg:justify-end">
              <Suspense fallback={<Receipt product={null} level={null} />}>
                <HeroReceipt />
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

/** Produk yang sering dibeli: jalan pintas di bawah kolom pencarian. */
async function OftenBought() {
  await connection();
  const { popular } = await getHomeSections();
  const items = popular.slice(0, 4);
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-caption text-putih/75">Sering dibeli:</span>
      {items.map((p) => (
        <Link
          key={p.id}
          href={`/produk/${p.slug}`}
          className="inline-flex min-h-9 items-center rounded-full border border-putih/30 px-3 text-caption font-semibold transition-colors hover:border-kunyit hover:text-kunyit"
        >
          {presentName(p.name).title}
        </Link>
      ))}
    </div>
  );
}

async function HeroReceipt() {
  await connection();
  const [{ popular }, loyalty] = await Promise.all([getHomeSections(), getPublicLoyaltyConfig()]);
  const p = popular[0];
  return (
    <Receipt
      product={p ? { name: presentName(p.name).title, price: p.sellingPrice } : null}
      level={loyalty.enabled ? (loyalty.levels[1] ?? loyalty.levels[0] ?? null) : null}
    />
  );
}

/** Struk contoh: cara belanja ditunjukkan sebagai struk, bukan daftar langkah. */
function Receipt({
  product,
  level,
}: {
  product: { name: string; price: bigint } | null;
  level: LoyaltyLevel | null;
}) {
  const name = product?.name ?? "Canva Pro 1 Bulan";
  const price = product?.price ?? 26_100n;
  const paid = level ? levelUnitPrice(price, level.discountBps, 0n) : price;
  return (
    <figure
      aria-label="Contoh struk belanja"
      className="kd-struk w-full max-w-sm rotate-1 bg-card px-6 pt-6 text-foreground shadow-angkat"
    >
      <figcaption className="flex items-baseline justify-between border-b border-dashed border-garis pb-3">
        <span className="text-label">Kedai Digi</span>
        <span className="text-caption text-muted-foreground">contoh struk</span>
      </figcaption>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 py-4 text-body">
        <dt className="min-w-0 truncate">{name}</dt>
        <dd className="text-right tabular-nums">{formatRupiah(price)}</dd>
        {level && paid < price ? (
          <>
            <dt className="text-success">
              Diskon {level.name} ({formatPercentBps(level.discountBps)})
            </dt>
            <dd className="text-right text-success tabular-nums">−{formatRupiah(price - paid)}</dd>
          </>
        ) : null}
        <dt className="border-t border-dashed border-garis pt-2 text-label">Total</dt>
        <dd className="border-t border-dashed border-garis pt-2 text-right text-label tabular-nums">
          {formatRupiah(paid)}
        </dd>
      </dl>
      <ul className="flex flex-col gap-2 border-t border-dashed border-garis pt-4 text-caption text-muted-foreground">
        <li className="flex justify-between gap-4">
          <span>Bayar</span>
          <span className="text-foreground">Saldo, diisi via QRIS</span>
        </li>
        <li className="flex justify-between gap-4">
          <span>Data akun</span>
          <span className="text-foreground">Muncul di halaman pesanan</span>
        </li>
        <li className="flex justify-between gap-4">
          <span>Proses</span>
          <span className="text-foreground">Otomatis, biasanya hitungan detik</span>
        </li>
      </ul>
    </figure>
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
        <section aria-labelledby="kategori" className="mx-auto max-w-6xl px-4 pt-14">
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
                  <span className="text-caption font-normal text-muted-foreground tabular-nums">{c.productCount}</span>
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
              ? [{ key: "laris", label: "Paling laris", href: "/produk", content: <ProductGrid products={popular} layout="rail" /> }]
              : []),
            ...(newest.length
              ? [{ key: "baru", label: "Baru masuk", href: "/produk?urut=terbaru", content: <ProductGrid products={newest} layout="rail" /> }]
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
              example={example ? { name: presentName(example.name).title, price: example.sellingPrice.toString() } : null}
            />
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button asChild>
              <Link href="/register">Daftar gratis</Link>
            </Button>
            <Link href="/dashboard" className="text-label text-primary hover:underline">
              Sudah punya akun? Lihat levelmu
            </Link>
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

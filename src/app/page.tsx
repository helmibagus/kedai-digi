import { ArrowRight, BadgeCheck, ChevronDown, QrCode, ShieldCheck, Zap } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type CSSProperties } from "react";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalog/product-card";
import { SearchBar } from "@/components/catalog/search-bar";
import { JsonLd } from "@/components/seo/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ProductLogo } from "@/components/catalog/product-logo";
import { ShelfTabs } from "@/components/catalog/shelf-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { presentCategory } from "@/server/catalog/present";
import { getHomeSections } from "@/server/catalog/queries";
import { organizationLd, websiteLd } from "@/server/seo/json-ld";

/**
 * Homepage (PRD 6.1): hero + pencarian + cara belanja, keunggulan, kategori, produk populer &
 * terbaru, ajakan mendaftar, FAQ singkat (pola "feature-rich showcase", UI/UX Pro Max). Bagian katalog dirender saat request (di dalam Suspense).
 */
const KEUNGGULAN = [
  { icon: Zap, title: "Diproses otomatis", body: "Langsung diteruskan ke penyedia setelah bayar." },
  { icon: QrCode, title: "Bayar pakai QRIS", body: "Semua aplikasi bank & e-wallet." },
  { icon: BadgeCheck, title: "Harga final", body: "Tanpa biaya tersembunyi." },
  { icon: ShieldCheck, title: "Data terenkripsi", body: "Hanya kamu yang bisa membukanya." },
];

const LANGKAH = [
  {
    n: 1,
    title: "Isi saldo lewat QRIS",
    short: "Isi saldo via QRIS",
    body: "Scan dari aplikasi bank atau e-wallet. Saldo masuk otomatis.",
    meta: "mulai Rp10.000",
  },
  {
    n: 2,
    title: "Pilih produk, bayar pakai saldo",
    short: "Pilih & bayar",
    body: "Harga final, pesanan langsung diteruskan ke penyedia.",
    meta: "satu klik",
  },
  {
    n: 3,
    title: "Data akun muncul di pesananmu",
    short: "Data langsung muncul",
    body: "Tersimpan terenkripsi, buka kapan saja dari akunmu.",
    meta: "biasanya hitungan detik",
  },
];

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
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-6">
              <Badge variant="accent" className="w-fit">
                Isi saldo via QRIS · pengiriman otomatis
              </Badge>
              <h1 className="max-w-2xl text-h1 text-balance sm:text-display">
                Kedai produk digital, langsung jadi.
              </h1>
              <p className="max-w-xl text-body-lg text-putih/90">
                Akun digital, langganan aplikasi, dan kode digital dengan harga final. Bayar dengan saldo,
                data pesanan langsung tampil di akunmu.
              </p>
              <div className="max-w-xl rounded-lg bg-card p-2 text-foreground shadow-angkat">
                <SearchBar size="lg" />
              </div>
              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg" variant="accent">
                  <Link href="/produk">
                    Lihat semua produk <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-putih/40 bg-transparent text-putih hover:bg-hijau-tua hover:text-putih"
                >
                  <Link href="/register">Daftar gratis</Link>
                </Button>
              </div>
              <Suspense fallback={<div className="h-12" aria-hidden="true" />}>
                <HeroStats />
              </Suspense>
            </div>

            <ol
              aria-label="Cara belanja (ringkas)"
              className="grid grid-cols-3 gap-2 sm:hidden"
            >
              {LANGKAH.map((l, i) => (
                <li
                  key={l.n}
                  className="kd-rise flex flex-col gap-1.5 rounded-lg bg-hijau-tua/70 p-3"
                  style={{ "--i": i + 2 } as CSSProperties}
                >
                  <span className="grid size-7 place-items-center rounded-full bg-kunyit text-caption font-bold text-tinta">
                    {l.n}
                  </span>
                  <span className="text-caption font-semibold leading-snug">{l.short}</span>
                </li>
              ))}
            </ol>

            <ol
              aria-label="Cara belanja di Kedai Digi"
              className="relative hidden flex-col gap-3 sm:flex rounded-xl bg-card p-4 text-foreground shadow-angkat sm:p-5"
            >
              <span
                aria-hidden="true"
                className="kd-draw absolute bottom-10 left-[2.15rem] top-10 w-0.5 bg-secondary sm:left-[2.4rem]"
              />
              {LANGKAH.map((l, i) => (
                <li
                  key={l.n}
                  className="kd-rise relative flex gap-4 rounded-lg bg-krem p-3"
                  style={{ "--i": i * 3 + 2 } as CSSProperties}
                >
                  <span
                    className={
                      "relative z-10 grid size-10 shrink-0 place-items-center rounded-full text-label font-bold " +
                      (l.n === 3 ? "bg-hijau-kedai text-putih" : "bg-kunyit text-tinta")
                    }
                  >
                    {l.n === 3 ? (
                      <span
                        aria-hidden="true"
                        className="kd-ping absolute inset-0 rounded-full bg-hijau-kedai/40"
                      />
                    ) : null}
                    <span className="relative">{l.n}</span>
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-label">{l.title}</span>
                    <span className="text-caption text-muted-foreground">{l.body}</span>
                    <span className="mt-1 w-fit rounded-full bg-secondary px-2 py-0.5 text-caption font-semibold text-primary">
                      {l.meta}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-label="Keunggulan Kedai Digi" className="border-b border-border bg-card">
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-4 px-4 py-5 lg:grid-cols-4">
            {KEUNGGULAN.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-secondary text-primary">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-label">{title}</span>
                  <span className="text-caption text-muted-foreground">{body}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <Suspense fallback={<HomeCatalogSkeleton />}>
          <HomeCatalog />
        </Suspense>

        <section aria-labelledby="ajakan" className="mx-auto max-w-6xl px-4 pt-14">
          <div className="motif-piksel relative overflow-hidden rounded-xl bg-hijau-tua px-6 py-10 text-putih sm:px-10">
            <div className="relative flex flex-col items-start gap-5 md:flex-row md:items-center md:justify-between">
              <div className="flex max-w-xl flex-col gap-2">
                <h2 id="ajakan" className="text-h2 text-balance">
                  Isi saldo sekali, belanja kapan saja.
                </h2>
                <p className="text-body text-putih/85">
                  Daftar gratis dengan email, isi saldo mulai Rp10.000 lewat QRIS, lalu beli produk dengan
                  satu klik.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button asChild size="lg" variant="accent">
                  <Link href="/register">Buat akun</Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-putih/40 bg-transparent text-putih hover:bg-hijau-kedai hover:text-putih"
                >
                  <Link href="/produk">Jelajahi katalog</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="faq-singkat">
          <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
            <h2 id="faq-singkat" className="text-h2">
              Pertanyaan yang sering ditanyakan
            </h2>
            <div className="mt-6 flex flex-col gap-3">
              {FAQ.map(({ q, a }) => (
                <details
                  key={q}
                  className="kd-accordion group rounded-lg border border-border bg-card transition-colors open:border-primary/40 open:shadow-kartu"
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
    a: "Pembayaran memakai QRIS, bisa discan dari aplikasi bank atau e-wallet apa pun. Harga yang tampil sudah final.",
  },
  {
    q: "Berapa lama pesanan diproses?",
    a: "Setelah pembayaran terverifikasi, pesanan diteruskan otomatis. Kebanyakan produk selesai dalam beberapa menit; estimasi tertera di tiap produk.",
  },
  {
    q: "Bagaimana kalau pesanan gagal?",
    a: "Jika pesanan gagal diproses, dana dikembalikan sesuai kebijakan refund. Detailnya ada di halaman Kebijakan Refund.",
  },
];

async function HomeCatalog() {
  await connection();
  const { popular, newest, categories, byCategory } = await getHomeSections();
  if (!popular.length && !newest.length) return null;
  return (
    <>
      {categories.length ? (
        <section aria-labelledby="kategori" className="mx-auto max-w-6xl px-4 pt-12">
          <div className="flex items-end justify-between gap-4">
            <h2 id="kategori" className="text-h2">
              Belanja per kategori
            </h2>
            <Link
              href="/produk"
              className="hidden items-center gap-1 text-label text-primary hover:underline sm:inline-flex"
            >
              Semua produk <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <ul className="-mx-4 mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-5">
            {categories.map((c, i) => (
              <li key={c.slug} className="kd-rise shrink-0 snap-start" style={{ "--i": i } as CSSProperties}>
                <Link
                  href={`/kategori/${c.slug}`}
                  className="group flex h-full min-w-44 items-center gap-3 rounded-lg border border-border bg-card p-3 transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-kartu motion-reduce:transition-none sm:min-w-0"
                >
                  <ProductLogo category={c.name} size="sm" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-label group-hover:text-primary">
                      {presentCategory(c.name)}
                    </span>
                    <span className="text-caption text-muted-foreground">{c.productCount} produk</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="rak" className="mx-auto max-w-6xl px-4 pt-12">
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
    </>
  );
}

function HomeCatalogSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-12">
      <div className="mb-6 h-8 w-48 animate-pulse rounded-md bg-garis" />
      <ProductGridSkeleton count={4} />
    </div>
  );
}

async function HeroStats() {
  await connection();
  const { stats } = await getHomeSections();
  if (!stats.products) return null;
  const items = [
    { value: stats.products.toLocaleString("id-ID"), label: "produk aktif" },
    { value: String(stats.categories), label: "kategori" },
    { value: "24 jam", label: "pesan kapan saja" },
  ];
  return (
    <dl className="grid max-w-md grid-cols-3 gap-3 border-t border-putih/15 pt-4">
      {items.map((it) => (
        <div key={it.label} className="flex flex-col">
          <dt className="sr-only">{it.label}</dt>
          <dd className="text-h3 tabular-nums text-kunyit">{it.value}</dd>
          <dd aria-hidden="true" className="text-caption text-putih/80">
            {it.label}
          </dd>
        </div>
      ))}
    </dl>
  );
}

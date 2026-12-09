import { ArrowRight, BadgeCheck, QrCode, ShieldCheck, Zap } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProductGrid, ProductGridSkeleton } from "@/components/catalog/product-card";
import { SearchBar } from "@/components/catalog/search-bar";
import { JsonLd } from "@/components/seo/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { presentCategory } from "@/server/catalog/present";
import { getHomeSections } from "@/server/catalog/queries";
import { organizationLd, websiteLd } from "@/server/seo/json-ld";

/**
 * Homepage (PRD 6.1): hero + pencarian, kategori unggulan, produk populer & terbaru,
 * keunggulan, FAQ singkat. Bagian katalog dirender saat request (di dalam Suspense).
 */
const KEUNGGULAN = [
  {
    icon: Zap,
    title: "Diproses otomatis",
    body: "Setelah pembayaran terverifikasi, pesanan langsung dikirim ke supplier tanpa menunggu admin.",
  },
  {
    icon: QrCode,
    title: "Bayar pakai QRIS",
    body: "Scan dari aplikasi bank atau e-wallet mana pun. Saldo masuk otomatis.",
  },
  {
    icon: BadgeCheck,
    title: "Harga final di depan",
    body: "Harga yang kamu lihat adalah harga yang kamu bayar. Tanpa biaya tersembunyi.",
  },
  {
    icon: ShieldCheck,
    title: "Data dijaga",
    body: "Data akun pesanan disimpan terenkripsi dan hanya bisa dibuka oleh kamu; setiap pembukaan tercatat.",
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
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-16 sm:py-24">
            <Badge variant="accent" className="w-fit">
              Isi saldo via QRIS · pengiriman otomatis
            </Badge>
            <h1 className="max-w-2xl text-h1 sm:text-display">Kedai produk digital, langsung jadi.</h1>
            <p className="max-w-xl text-body-lg text-putih/90">
              Toko produk digital untuk akun digital dan layanan digital. Harga final, bayar dengan saldo,
              data pesanan langsung tampil di akunmu.
            </p>
            <div className="max-w-xl rounded-lg bg-card p-2 text-foreground">
              <SearchBar size="lg" />
            </div>
          </div>
        </section>

        <Suspense fallback={<HomeCatalogSkeleton />}>
          <HomeCatalog />
        </Suspense>

        <section aria-labelledby="keunggulan" className="motif-piksel">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
            <h2 id="keunggulan" className="text-h2">
              Kenapa belanja di Kedai Digi
            </h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {KEUNGGULAN.map(({ icon: Icon, title, body }) => (
                <Card key={title}>
                  <CardHeader>
                    <span className="flex size-10 items-center justify-center rounded-md bg-secondary text-primary">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <CardTitle>{title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-body text-muted-foreground">{body}</p>
                  </CardContent>
                </Card>
              ))}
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
                <details key={q} className="group rounded-lg border border-border bg-card p-4">
                  <summary className="cursor-pointer list-none text-label marker:hidden">
                    <span className="flex items-center justify-between gap-4">
                      {q}
                      <span aria-hidden="true" className="text-muted-foreground group-open:rotate-45">
                        +
                      </span>
                    </span>
                  </summary>
                  <p className="mt-2 text-body text-muted-foreground">{a}</p>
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
  const { popular, newest, categories } = await getHomeSections();
  if (!popular.length && !newest.length) return null;
  return (
    <>
      {categories.length ? (
        <section aria-labelledby="kategori" className="mx-auto max-w-6xl px-4 pt-12">
          <h2 id="kategori" className="text-h2">
            Kategori pilihan
          </h2>
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/kategori/${c.slug}`}
                  className="flex h-full flex-col gap-1 rounded-lg border border-border bg-card p-4 hover:border-primary"
                >
                  <span className="text-label">{presentCategory(c.name)}</span>
                  <span className="text-caption text-muted-foreground">{c.productCount} produk</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <HomeShelf id="populer" title="Paling laris" href="/produk" items={popular} />
      <HomeShelf id="terbaru" title="Baru masuk" href="/produk?urut=terbaru" items={newest} />
    </>
  );
}

function HomeShelf({
  id,
  title,
  href,
  items,
}: {
  id: string;
  title: string;
  href: string;
  items: Awaited<ReturnType<typeof getHomeSections>>["popular"];
}) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={id} className="mx-auto max-w-6xl px-4 pt-12">
      <div className="flex items-end justify-between gap-4">
        <h2 id={id} className="text-h2">
          {title}
        </h2>
        <Link href={href} className="inline-flex items-center gap-1 text-label text-primary hover:underline">
          Lihat semua <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <div className="mt-6">
        <ProductGrid products={items} />
      </div>
    </section>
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

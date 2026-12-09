import {
  CircleCheck,
  Clock,
  KeyRound,
  Link2,
  PackageCheck,
  ShieldCheck,
  Ticket,
  Wrench,
  Zap,
} from "lucide-react";
import { TrackEvent } from "@/components/analytics/track-event";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ComponentType } from "react";
import { ProductGrid, StockPill } from "@/components/catalog/product-card";
import { ProductLogo } from "@/components/catalog/product-logo";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { activeDiscountBps, getPublicLoyaltyConfig, getUserLoyalty, levelPricesFor } from "@/server/account/loyalty";
import { getCurrentUser } from "@/server/auth/session";
import { publicSiteUrl } from "@/server/brand";
import { getLiveStock } from "@/server/catalog/live-stock";
import { presentCategory, presentName, presentProduct } from "@/server/catalog/present";
import { getPublicProduct, listRelatedProducts } from "@/server/catalog/queries";
import { plainSummary, sanitizeDescription } from "@/server/catalog/rich-text";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps } from "@/shared/loyalty";
import { connection } from "next/server";

const DELIVERY = {
  CODE: {
    icon: Ticket,
    label: "Kode voucher",
    body: "Kode tampil di halaman pesanan. Email hanya berisi link ke pesanan.",
  },
  CREDENTIAL: {
    icon: KeyRound,
    label: "Data akun / login",
    body: "Data login tampil di halaman pesanan (tersimpan terenkripsi). Email hanya berisi link, tanpa data akun.",
  },
  LINK: { icon: Link2, label: "Link aktivasi", body: "Link aktivasi tampil di halaman pesanan." },
  SERVICE: { icon: Wrench, label: "Layanan", body: "Diproses ke akun tujuan yang kamu isi saat checkout." },
} as const;

export async function generateMetadata({ params }: PageProps<"/produk/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublicProduct(slug);
  // notFound() di metadata → status 404 sungguhan untuk crawler (metadata tidak di-stream untuk bot).
  if (!product) notFound();
  const { title } = presentName(product.name);
  const description =
    product.metaDescription ??
    (plainSummary(product.description, 120) ||
      `${title} harga ${formatRupiah(product.sellingPrice)}. Bayar pakai QRIS, diproses otomatis di Kedai Digi.`);
  return {
    title: product.metaTitle ?? `${title} — ${formatRupiah(product.sellingPrice)}`,
    description,
    alternates: { canonical: `/produk/${product.slug}` },
    openGraph: { title, description, type: "website" },
  };
}

export default function ProductPage({ params }: PageProps<"/produk/[slug]">) {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
        <Suspense fallback={<DetailSkeleton />}>
          <ProductDetail params={params} />
        </Suspense>
      </div>
    </Storefront>
  );
}

async function ProductDetail({ params }: Pick<PageProps<"/produk/[slug]">, "params">) {
  const { slug } = await params;
  const product = await getPublicProduct(slug);
  if (!product) notFound();

  const { title, tags } = presentProduct(product);
  const category = product.category ? presentCategory(product.category.name) : null;
  const delivery = DELIVERY[product.deliveryType];
  const instant = Boolean(product.estimatedTime?.toLowerCase().startsWith("instan"));
  // Stok habis di supplier → halaman tetap ada, tombol beli dinonaktifkan.
  const source = product.supplierProducts.find((s) => s.isAvailable) ?? null;
  const descriptionHtml = sanitizeDescription(product.description);
  const url = `${publicSiteUrl()}/produk/${product.slug}`;

  // Structured data Product + Offer (PRD 17). `<` di-escape agar aman di dalam <script>.
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Product",
    name: title,
    description: plainSummary(product.description, 300) || undefined,
    category: category ?? undefined,
    url,
    sku: product.slug,
    brand: { "@type": "Brand", name: "Kedai Digi" },
    offers: {
      "@type": "Offer",
      price: product.sellingPrice.toString(),
      priceCurrency: "IDR",
      availability:
        source && (source.stock ?? 1) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url,
      seller: { "@type": "Organization", name: "Kedai Digi" },
    },
  }).replace(/</g, "\\u003c");

  const crumbs = [
    { href: "/", label: "Beranda" },
    { href: "/produk", label: "Produk" },
    ...(product.category && category
      ? [{ href: `/kategori/${product.category.slug}`, label: category }]
      : []),
    { label: title },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <TrackEvent
        name="view_item"
        params={{
          currency: "IDR",
          value: Number(product.sellingPrice),
          items: [{ item_id: product.slug, item_name: title, price: Number(product.sellingPrice) }],
        }}
      />
      <Breadcrumbs items={crumbs} path={`/produk/${product.slug}`} />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <ProductLogo category={product.category?.name} name={product.name} size="lg" />
          {product.category ? (
            <Link
              href={`/kategori/${product.category.slug}`}
              className="text-label text-primary hover:underline"
            >
              {category}
            </Link>
          ) : null}
          {instant ? (
            <Badge variant="success" className="gap-1">
              <Zap aria-hidden="true" className="size-3" />
              Pengiriman otomatis
            </Badge>
          ) : null}
          {product.isFeatured ? <Badge variant="accent">Terlaris</Badge> : null}
        </div>
        <h1 className="text-h1">{title}</h1>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8">
        {/* Di HP panel harga tampil tepat setelah judul; di desktop menempel di kanan. */}
        <div className="order-2 flex flex-col gap-6 lg:order-1">
          {tags.length ? (
            <section aria-labelledby="poin" className="rounded-lg border border-border bg-card p-5">
              <h2 id="poin" className="text-h3">
                Yang kamu dapat
              </h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {tags.map((t) => (
                  <li key={t} className="flex gap-2 text-body">
                    <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="deskripsi" className="flex flex-col gap-2">
            <h2 id="deskripsi" className="text-h3">
              Deskripsi
            </h2>
            {descriptionHtml ? (
              <div
                className="deskripsi-produk rounded-lg border border-border bg-card p-5 text-body"
                // Sudah disanitasi di server (allowlist tag, tanpa atribut/link) — lihat rich-text.ts.
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            ) : (
              <p className="text-body text-muted-foreground">Deskripsi produk sedang dilengkapi.</p>
            )}
            <p className="text-caption text-muted-foreground">
              Deskripsi dari penyedia produk. Ada pertanyaan sebelum membeli?{" "}
              <Link href="/kontak" className="underline">
                Hubungi kami
              </Link>
              .
            </p>
          </section>

          {product.instructions ? (
            <section aria-labelledby="cara-pakai" className="flex flex-col gap-2">
              <h2 id="cara-pakai" className="text-h3">
                Cara pakai
              </h2>
              <p className="whitespace-pre-line text-body text-muted-foreground">{product.instructions}</p>
            </section>
          ) : null}
        </div>

        <aside className="order-1 flex flex-col gap-4 lg:sticky lg:top-24 lg:order-2 lg:self-start">
          <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-caption text-muted-foreground">Harga per item</p>
                <p className="text-harga text-primary">{formatRupiah(product.sellingPrice)}</p>
              </div>
              {source ? (
                <Suspense fallback={<StockPill stock={source.stock} />}>
                  <LiveStock
                    code={source.supplier.code}
                    externalId={source.externalId}
                    fallback={source.stock}
                  />
                </Suspense>
              ) : (
                <StockPill stock={0} />
              )}
            </div>
            {source ? (
              <Suspense fallback={<div className="h-10" aria-hidden="true" />}>
                <LevelPriceHint productId={product.id} sellingPrice={product.sellingPrice} />
              </Suspense>
            ) : null}
            {!source ? (
              <p className="rounded-md bg-muted px-3 py-2 text-caption text-muted-foreground">
                Stok sedang habis di penyedia. Halaman ini tetap ada; cek lagi nanti atau lihat produk serupa
                di kategori yang sama.
              </p>
            ) : null}
            <p className="text-caption text-muted-foreground">
              Harga final, sudah termasuk biaya. Dibayar dengan saldo Kedai Digi (isi saldo via QRIS).
            </p>
            {/* Form GET biasa: halaman produk tetap statis; cek login, stok, dan saldo di /checkout. */}
            <form action={`/checkout/${product.slug}`} className="flex flex-col gap-3">
              {product.maxQty > product.minQty ? (
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="jumlah" className="text-label">
                    Jumlah
                  </label>
                  <Input
                    id="jumlah"
                    name="jumlah"
                    type="number"
                    inputMode="numeric"
                    min={product.minQty}
                    max={Math.min(product.maxQty, 50)}
                    defaultValue={product.minQty}
                    className="w-24 text-center"
                  />
                </div>
              ) : (
                <input type="hidden" name="jumlah" value={product.minQty} />
              )}
              <Button type="submit" size="lg" disabled={!source}>
                {source ? "Beli sekarang" : "Stok habis"}
              </Button>
            </form>
          </div>

          <dl className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 text-body">
            <InfoRow icon={delivery.icon} term="Yang dikirim" value={delivery.label} hint={delivery.body} />
            <InfoRow
              icon={Clock}
              term="Waktu proses"
              value={product.estimatedTime || "Diproses otomatis setelah pembayaran"}
            />
            <InfoRow
              icon={PackageCheck}
              term="Jumlah per pesanan"
              value={
                product.maxQty > product.minQty
                  ? `${product.minQty}–${product.maxQty} item`
                  : `${product.minQty} item`
              }
            />
            <InfoRow
              icon={ShieldCheck}
              term="Garansi"
              value="Tanpa garansi"
              hint="Cek data segera setelah diterima. Pesanan yang gagal diproses dikembalikan ke saldo sesuai Kebijakan Refund."
            />
          </dl>
        </aside>
      </div>

      {product.category ? (
        <Suspense fallback={null}>
          <Related categorySlug={product.category.slug} excludeSlug={product.slug} category={category} />
        </Suspense>
      ) : null}

      {/* Ponsel: bilah beli menempel di bawah agar tombol selalu terjangkau saat menggulir. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-4 py-3 shadow-angkat backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-caption text-muted-foreground">{title}</p>
            <p className="text-h3 text-primary tabular-nums">{formatRupiah(product.sellingPrice)}</p>
          </div>
          {source ? (
            <Button asChild size="lg">
              <Link href={`/checkout/${product.slug}?jumlah=${product.minQty}`}>Beli sekarang</Link>
            </Button>
          ) : (
            <Button size="lg" disabled>
              Stok habis
            </Button>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="h-20 lg:hidden" />
    </>
  );
}

async function Related({
  categorySlug,
  excludeSlug,
  category,
}: {
  categorySlug: string;
  excludeSlug: string;
  category: string | null;
}) {
  const items = await listRelatedProducts(categorySlug, excludeSlug);
  if (!items.length) return null;
  return (
    <section aria-labelledby="terkait" className="flex flex-col gap-4 border-t border-border pt-8">
      <div className="flex items-end justify-between gap-4">
        <h2 id="terkait" className="text-h2">
          Produk lain di {category ?? "kategori ini"}
        </h2>
        <Link href={`/kategori/${categorySlug}`} className="text-label text-primary hover:underline">
          Lihat semua
        </Link>
      </div>
      <ProductGrid products={items} />
    </section>
  );
}

/**
 * Harga sesuai level pembeli yang sedang login (dirender saat request, halaman tetap PPR).
 * Tamu melihat ajakan singkat ke penjelasan level di beranda.
 */
async function LevelPriceHint({ productId, sellingPrice }: { productId: string; sellingPrice: bigint }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    const config = await getPublicLoyaltyConfig();
    const top = config.levels.at(-1);
    if (!config.enabled || !top) return null;
    return (
      <p className="text-caption text-muted-foreground">
        Pembeli langganan dapat diskon sampai {formatPercentBps(top.discountBps)}.{" "}
        <Link href="/#level" className="font-semibold text-primary hover:underline">
          Cara naik level
        </Link>
      </p>
    );
  }
  const loyalty = await getUserLoyalty(user.id);
  const bps = activeDiscountBps(loyalty);
  const price = (await levelPricesFor([{ id: productId, sellingPrice }], bps)).get(productId);
  if (price !== undefined) {
    return (
      <p className="rounded-md bg-secondary px-3 py-2 text-body">
        Harga level {loyalty.current.name} kamu:{" "}
        <strong className="text-primary tabular-nums">{formatRupiah(price)}</strong>{" "}
        <span className="text-caption text-muted-foreground">(hemat {formatRupiah(sellingPrice - price)})</span>
      </p>
    );
  }
  if (loyalty.next && loyalty.enabled) {
    return (
      <p className="text-caption text-muted-foreground">
        Belanja {formatRupiah(loyalty.toNext)} lagi untuk level {loyalty.next.name}, diskon{" "}
        {formatPercentBps(loyalty.next.discountBps)} semua produk.
      </p>
    );
  }
  return null;
}

/** Stok terkini dari supplier (cache ±1 menit); fallback ke stok sinkron terakhir. */
async function LiveStock({
  code,
  externalId,
  fallback,
}: {
  code: string;
  externalId: string;
  fallback: number | null;
}) {
  const live = await getLiveStock(code, externalId);
  return (
    <div className="flex flex-col items-end">
      <StockPill stock={live ? live.stock : fallback} />
      <span className="text-caption text-muted-foreground">
        {live ? "stok realtime" : "per sinkron terakhir"}
      </span>
    </div>
  );
}

function InfoRow({
  icon: Icon,
  term,
  value,
  hint,
}: {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  term: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="relative pl-8">
      <dt className="text-caption text-muted-foreground">
        <Icon aria-hidden className="absolute left-0 top-0.5 size-5 text-primary" />
        {term}
      </dt>
      <dd className="text-label">{value}</dd>
      {hint ? <dd className="text-caption text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex flex-col gap-4">
        <div className="h-10 w-2/3 animate-pulse rounded-md bg-garis" />
        <div className="h-40 animate-pulse rounded-lg bg-garis" />
      </div>
      <div className="h-72 animate-pulse rounded-lg bg-garis" />
    </div>
  );
}

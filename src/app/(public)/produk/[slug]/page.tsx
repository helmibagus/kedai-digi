import { Clock, KeyRound, Link2, ShieldCheck, Ticket, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductThumb } from "@/components/catalog/product-card";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { publicSiteUrl } from "@/lib/brand";
import { getPublicProduct } from "@/lib/catalog/queries";
import { formatRupiah } from "@/lib/format";

const DELIVERY = {
  CODE: {
    icon: Ticket,
    label: "Kode voucher",
    body: "Kode dikirim ke halaman pesanan dan email setelah pembayaran.",
  },
  CREDENTIAL: {
    icon: KeyRound,
    label: "Akun / kredensial",
    body: "Detail akun dikirim terenkripsi ke halaman pesanan.",
  },
  LINK: { icon: Link2, label: "Link aktivasi", body: "Link aktivasi dikirim ke halaman pesanan." },
  SERVICE: { icon: Wrench, label: "Layanan", body: "Diproses ke akun tujuan yang kamu isi saat checkout." },
} as const;

export async function generateMetadata({ params }: PageProps<"/produk/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublicProduct(slug);
  if (!product) return { title: "Produk tidak ditemukan", robots: { index: false } };
  const description =
    product.metaDescription ??
    `${product.name} harga ${formatRupiah(product.sellingPrice)}. Bayar pakai QRIS, diproses otomatis di Kedai Digi.`;
  return {
    title: product.metaTitle ?? `${product.name} — ${formatRupiah(product.sellingPrice)}`,
    description,
    alternates: { canonical: `/produk/${product.slug}` },
    openGraph: { title: product.name, description, type: "website" },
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

  const delivery = DELIVERY[product.deliveryType];
  const url = `${publicSiteUrl()}/produk/${product.slug}`;
  // Structured data Product + Offer (PRD 17). `<` di-escape agar aman di dalam <script>.
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? undefined,
    category: product.category?.name,
    url,
    brand: { "@type": "Brand", name: "Kedai Digi" },
    offers: {
      "@type": "Offer",
      price: product.sellingPrice.toString(),
      priceCurrency: "IDR",
      availability: "https://schema.org/InStock",
      url,
    },
  }).replace(/</g, "\\u003c");

  const crumbs = [
    { href: "/", label: "Beranda" },
    { href: "/produk", label: "Produk" },
    ...(product.category
      ? [{ href: `/kategori/${product.category.slug}`, label: product.category.name }]
      : []),
    { label: product.name },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <Breadcrumbs items={crumbs} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <ProductThumb
            name={product.name}
            category={product.category?.name}
            imageUrl={product.imageUrl}
            className="aspect-[16/9]"
          />
          <section aria-labelledby="deskripsi" className="flex flex-col gap-2">
            <h2 id="deskripsi" className="text-h3">
              Deskripsi
            </h2>
            <p className="whitespace-pre-line text-body text-muted-foreground">
              {product.description || "Deskripsi produk sedang dilengkapi."}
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

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
            <div className="flex flex-wrap gap-2">
              {product.category ? <Badge variant="outline">{product.category.name}</Badge> : null}
              {product.isFeatured ? <Badge variant="accent">Terlaris</Badge> : null}
            </div>
            <h1 className="text-h2">{product.name}</h1>
            <p className="text-harga text-primary">{formatRupiah(product.sellingPrice)}</p>
            <p className="text-caption text-muted-foreground">
              Harga final. Tidak ada biaya tambahan saat bayar.
            </p>
            <Button size="lg" disabled aria-describedby="checkout-info">
              Beli sekarang
            </Button>
            <p id="checkout-info" className="text-caption text-muted-foreground">
              Checkout dengan QRIS segera hadir.{" "}
              <Link href="/register" className="underline">
                Daftar dulu
              </Link>{" "}
              supaya siap belanja saat dibuka.
            </p>
          </div>

          <dl className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5 text-body">
            <InfoRow icon={delivery.icon} term="Pengiriman" value={delivery.label} hint={delivery.body} />
            <InfoRow
              icon={Clock}
              term="Estimasi proses"
              value={product.estimatedTime || "Otomatis, biasanya beberapa menit"}
            />
            <InfoRow
              icon={ShieldCheck}
              term="Garansi"
              value={product.warrantyDays > 0 ? `${product.warrantyDays} hari` : "Tanpa garansi"}
              hint={product.warrantyTerms ?? undefined}
            />
          </dl>
        </aside>
      </div>
    </>
  );
}

function InfoRow({
  icon: Icon,
  term,
  value,
  hint,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  term: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex gap-3">
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
      <div>
        <dt className="text-caption text-muted-foreground">{term}</dt>
        <dd className="text-label">{value}</dd>
        {hint ? <dd className="text-caption text-muted-foreground">{hint}</dd> : null}
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="aspect-[16/9] animate-pulse rounded-md bg-garis" />
      <div className="h-72 animate-pulse rounded-lg bg-garis" />
    </div>
  );
}

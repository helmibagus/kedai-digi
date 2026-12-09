import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogBrowser } from "@/components/catalog/catalog-browser";
import { ProductGridSkeleton } from "@/components/catalog/product-card";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { parseSort } from "@/server/catalog/queries";

export async function generateMetadata({ searchParams }: PageProps<"/produk">): Promise<Metadata> {
  const sp = await searchParams;
  const filtered = Boolean(sp.q || sp.hal || sp.urut || sp.kategori);
  return {
    title: "Semua produk digital",
    description:
      "Akun media sosial, email, dan layanan digital dengan harga final. Bayar pakai saldo atau QRIS.",
    alternates: { canonical: "/produk" },
    // Variasi hasil pencarian/filter tidak diindeks agar tidak jadi konten duplikat (PRD 17).
    robots: filtered ? { index: false, follow: true } : undefined,
  };
}

export default function CatalogPage({ searchParams }: PageProps<"/produk">) {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-10 pt-10">
        <div className="flex flex-col gap-2">
          <Breadcrumbs items={[{ href: "/", label: "Beranda" }, { label: "Produk" }]} path="/produk" />
          <h1 className="text-h1">Semua produk</h1>
          <p className="max-w-2xl text-body text-muted-foreground">
            Akun media sosial, email, dan layanan digital dengan harga final. Bayar pakai saldo atau QRIS,
            data akun langsung muncul di halaman pesanan.
          </p>
        </div>
        <Suspense fallback={<ProductGridSkeleton />}>
          <CatalogResults searchParams={searchParams} />
        </Suspense>
      </div>
    </Storefront>
  );
}

async function CatalogResults({ searchParams }: { searchParams: PageProps<"/produk">["searchParams"] }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return (
    <CatalogBrowser
      basePath="/produk"
      q={one(sp.q)}
      category={one(sp.kategori)}
      sort={parseSort(one(sp.urut))}
      page={Number(one(sp.hal)) || 1}
    />
  );
}

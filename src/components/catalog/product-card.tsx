import { Gamepad2, Gift, MonitorPlay, Package, Share2, Wrench } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { ProductCardData } from "@/lib/catalog/queries";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Ikon pengganti gambar berdasarkan kata kunci kategori (supplier jarang memberi gambar). */
function CategoryIcon({ label }: { label: string }) {
  const c = label.toLowerCase();
  const props = { className: "size-10", strokeWidth: 1.75 };
  if (/(game|diamond|top ?up)/.test(c)) return <Gamepad2 {...props} />;
  if (/(stream|film|musik|video)/.test(c)) return <MonitorPlay {...props} />;
  if (/(sosial|social|followers|instagram|tiktok)/.test(c)) return <Share2 {...props} />;
  if (/(voucher|gift)/.test(c)) return <Gift {...props} />;
  if (/(software|produktiv|tools|aplikasi)/.test(c)) return <Wrench {...props} />;
  return <Package {...props} />;
}

export function ProductThumb({
  name,
  category,
  imageUrl,
  className,
}: {
  name: string;
  category?: string;
  imageUrl?: string | null;
  className?: string;
}) {
  // Gambar eksternal belum diizinkan CSP; hanya gambar lokal yang ditampilkan.
  if (imageUrl?.startsWith("/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={imageUrl} alt="" className={cn("aspect-[4/3] w-full rounded-md object-cover", className)} />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cn(
        "motif-piksel flex aspect-[4/3] w-full items-center justify-center rounded-md bg-secondary text-primary",
        className,
      )}
    >
      <CategoryIcon label={category ?? name} />
    </div>
  );
}

export function ProductCard({ product, priority }: { product: ProductCardData; priority?: boolean }) {
  return (
    <Link
      href={`/produk/${product.slug}`}
      prefetch={priority ? true : undefined}
      className="group flex flex-col gap-3 rounded-lg border border-border bg-card p-3 shadow-kartu transition-shadow hover:shadow-angkat focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <div className="relative">
        <ProductThumb name={product.name} category={product.category?.name} imageUrl={product.imageUrl} />
        {product.isFeatured ? (
          <Badge variant="accent" className="absolute left-2 top-2">
            Terlaris
          </Badge>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1">
        {product.category ? (
          <p className="text-caption text-muted-foreground">{product.category.name}</p>
        ) : null}
        <h3 className="line-clamp-2 text-label text-foreground group-hover:text-primary">{product.name}</h3>
        <p className="mt-auto pt-1 text-harga text-foreground">{formatRupiah(product.sellingPrice)}</p>
      </div>
    </Link>
  );
}

export function ProductGrid({
  products,
  priorityCount = 0,
}: {
  products: ProductCardData[];
  priorityCount?: number;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {products.map((p, i) => (
        <li key={p.id} className="flex">
          <div className="flex w-full [&>a]:w-full">
            <ProductCard product={p} priority={i < priorityCount} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
      aria-busy="true"
      aria-label="Memuat produk"
    >
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3">
          <div className="aspect-[4/3] animate-pulse rounded-md bg-secondary" />
          <div className="h-3 w-1/3 animate-pulse rounded-sm bg-garis" />
          <div className="h-4 w-4/5 animate-pulse rounded-sm bg-garis" />
          <div className="h-6 w-1/2 animate-pulse rounded-sm bg-garis" />
        </li>
      ))}
    </ul>
  );
}

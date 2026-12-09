import {
  AtSign,
  Gamepad2,
  Gift,
  KeyRound,
  Mail,
  MonitorPlay,
  Package,
  Share2,
  Wrench,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { ProductLogo } from "@/components/catalog/product-logo";
import { Badge } from "@/components/ui/badge";
import { presentCategory, presentProduct, stockLabel } from "@/server/catalog/present";
import type { ProductCardData } from "@/server/catalog/queries";
import { formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";

/** Ikon pengganti gambar berdasarkan kata kunci kategori (supplier jarang memberi gambar). */
export function CategoryIcon({ label }: { label: string }) {
  const c = label.toLowerCase();
  const props = { className: "size-10", strokeWidth: 1.75 };
  if (/(game|diamond|top ?up)/.test(c)) return <Gamepad2 {...props} />;
  if (/(stream|film|musik|video)/.test(c)) return <MonitorPlay {...props} />;
  if (/(mail|outlook|gmail|hotmail|yahoo)/.test(c)) return <Mail {...props} />;
  if (/(sosial|social|followers|instagram|tiktok|twitter|threads|facebook|telegram|discord|twitch)/.test(c))
    return <Share2 {...props} />;
  if (/(dating|forum|reddit)/.test(c)) return <AtSign {...props} />;
  if (/(account|akun|apple id|vpn)/.test(c)) return <KeyRound {...props} />;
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

export function StockPill({ stock, className }: { stock: number | null | undefined; className?: string }) {
  const { text, tone } = stockLabel(stock);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-caption",
        tone === "ok" && "text-primary",
        tone === "low" && "font-semibold text-warning",
        tone === "out" && "text-destructive",
        tone === "unknown" && "text-muted-foreground",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 rounded-full",
          tone === "ok" && "bg-primary",
          tone === "low" && "bg-warning",
          tone === "out" && "bg-destructive",
          tone === "unknown" && "bg-muted-foreground",
        )}
      />
      {text}
    </span>
  );
}

export function ProductCard({
  product,
  priority,
  levelPrice,
}: {
  product: ProductCardData;
  priority?: boolean;
  /** Harga setelah potongan level pembeli yang sedang login (bila ada). */
  levelPrice?: bigint;
}) {
  const { title, tags } = presentProduct(product);
  const category = product.category ? presentCategory(product.category.name) : null;
  const stock = product.supplierProducts[0]?.stock;
  const instant = Boolean(product.estimatedTime?.toLowerCase().startsWith("instan"));
  return (
    <Link
      href={`/produk/${product.slug}`}
      prefetch={priority ? true : undefined}
      title={title}
      className="group flex h-full cursor-pointer flex-col gap-3 rounded-lg border border-border bg-card p-3 transition-colors duration-150 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-4"
    >
      {product.imageUrl?.startsWith("/") ? (
        <ProductThumb
          name={title}
          category={category ?? undefined}
          imageUrl={product.imageUrl}
          className="aspect-[16/9]"
        />
      ) : null}
      <div className="flex items-center gap-3">
        <ProductLogo category={product.category?.name} name={product.name} size="md" />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="w-full truncate text-caption text-muted-foreground">
            {category ?? "Produk digital"}
          </span>
          {product.isFeatured ? (
            <Badge variant="accent">Terlaris</Badge>
          ) : instant ? (
            <Badge variant="success" className="gap-1" title="Pengiriman otomatis">
              <Zap aria-hidden="true" className="size-3" />
              Otomatis
            </Badge>
          ) : null}
        </div>
      </div>
      <h3 className="line-clamp-2 text-label text-foreground group-hover:text-primary">{title}</h3>
      {tags.length ? (
        <ul className="flex flex-wrap gap-1" aria-label="Keterangan produk">
          {tags.slice(0, 2).map((t, i) => (
            <li
              key={t}
              className={cn(
                "max-w-full truncate rounded-sm bg-secondary px-2 py-0.5 text-caption text-secondary-foreground",
                // Di HP cukup satu label agar kartu tetap ringkas.
                i > 0 && "hidden sm:block",
              )}
            >
              {t}
            </li>
          ))}
          {tags.length > 2 ? (
            <li className="px-1 py-0.5 text-caption text-muted-foreground">+{tags.length - 2}</li>
          ) : null}
        </ul>
      ) : null}
      <div className="mt-auto flex flex-col gap-1 border-t border-border pt-3 sm:flex-row sm:items-end sm:justify-between sm:gap-2">
        {levelPrice !== undefined && levelPrice < product.sellingPrice ? (
          <p className="flex flex-col">
            <s className="text-caption text-muted-foreground tabular-nums">{formatRupiah(product.sellingPrice)}</s>
            <span className="text-harga text-primary tabular-nums">
              <span className="sr-only">Harga levelmu </span>
              {formatRupiah(levelPrice)}
            </span>
          </p>
        ) : (
          <p className="text-harga text-foreground">{formatRupiah(product.sellingPrice)}</p>
        )}
        <StockPill stock={stock} className="whitespace-nowrap sm:pb-1" />
      </div>
    </Link>
  );
}

export function ProductGrid({
  products,
  priorityCount = 0,
  layout = "grid",
  levelPrices,
}: {
  products: ProductCardData[];
  priorityCount?: number;
  levelPrices?: Map<string, bigint>;
  /** "rail": di layar kecil jadi rel geser horizontal (snap), di sm+ tetap grid. */
  layout?: "grid" | "rail";
}) {
  const rail = layout === "rail";
  return (
    <ul
      className={
        rail
          ? "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-3 [scrollbar-width:thin] sm:mx-0 sm:grid sm:snap-none sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4"
          : "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4"
      }
    >
      {products.map((p, i) => (
        <li
          key={p.id}
          className={rail ? "flex w-[72%] shrink-0 snap-start sm:w-auto" : "flex"}
        >
          <div className="flex w-full [&>a]:w-full">
            <ProductCard product={p} priority={i < priorityCount} levelPrice={levelPrices?.get(p.id)} />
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
        <li key={i} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
          <div className="flex items-center gap-2">
            <div className="size-9 animate-pulse rounded-md bg-secondary" />
            <div className="h-3 w-1/3 animate-pulse rounded-sm bg-garis" />
          </div>
          <div className="h-4 w-4/5 animate-pulse rounded-sm bg-garis" />
          <div className="h-6 w-1/2 animate-pulse rounded-sm bg-garis" />
        </li>
      ))}
    </ul>
  );
}

import { QrCode, ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { EmptyState, FilterChips, PageHeader } from "@/components/account/page-header";
import { Pagination } from "@/components/catalog/pagination";
import { ProductLogo } from "@/components/catalog/product-logo";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { listUserOrders, ORDER_GROUPS, type OrderGroup } from "@/server/orders/queries";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Pesanan saya" };

const FILTERS: { key: OrderGroup | "semua"; label: string; tone?: "ok" | "wait" | "bad" }[] = [
  { key: "semua", label: "Semua" },
  { key: "bayar", label: "Menunggu bayar", tone: "wait" },
  { key: "proses", label: "Diproses", tone: "wait" },
  { key: "selesai", label: "Selesai", tone: "ok" },
  { key: "gagal", label: "Gagal / batal", tone: "bad" },
];

export default function OrdersPage({ searchParams }: PageProps<"/dashboard/pesanan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  );
}

async function Orders({ searchParams }: Pick<PageProps<"/dashboard/pesanan">, "searchParams">) {
  const user = await requireUser("/dashboard/pesanan");
  const sp = await searchParams;
  const page = Number(Array.isArray(sp.hal) ? sp.hal[0] : sp.hal) || 1;
  const raw = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const group = raw && raw in ORDER_GROUPS ? (raw as OrderGroup) : undefined;
  const data = await listUserOrders(user.id, page, group);
  const qs = (g: string, hal?: number) => {
    const p = new URLSearchParams();
    if (g !== "semua") p.set("status", g);
    if (hal && hal > 1) p.set("hal", String(hal));
    const s = p.toString();
    return `/dashboard/pesanan${s ? `?${s}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={ReceiptText}
        title="Pesanan saya"
        description="Data akun dari setiap pesanan tersimpan di sini dan bisa dibuka kapan saja."
        actions={
          <Button asChild>
            <Link href="/produk">Belanja lagi</Link>
          </Button>
        }
      />

      <FilterChips
        label="Saring pesanan"
        items={FILTERS.filter((f) => f.key === "semua" || data.counts[f.key] > 0 || f.key === group).map((f) => ({
          href: qs(f.key),
          label: f.label,
          count: data.counts[f.key],
          tone: f.tone,
          active: (group ?? "semua") === f.key,
        }))}
      />

      {data.items.length === 0 ? (
        <EmptyState
          title={group ? "Tidak ada pesanan di sini" : "Belum ada pesanan"}
          body={
            group
              ? "Coba filter lain, atau lihat semua pesanan."
              : "Pilih produk di katalog, bayar pakai saldo atau QRIS, dan data akunnya muncul di sini."
          }
          action={
            <Button asChild variant={group ? "outline" : "default"}>
              <Link href={group ? "/dashboard/pesanan" : "/produk"}>{group ? "Lihat semua" : "Buka katalog"}</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {data.items.map((o) => {
            const first = o.items[0];
            const unpaid = o.status === "PENDING_PAYMENT";
            const dim = ["FAILED", "CANCELLED", "REFUNDED"].includes(o.status);
            return (
              <li key={o.orderNumber} className="kd-tiket-bayang">
                <Link
                  href={`/dashboard/pesanan/${o.orderNumber}`}
                  className={cn(
                    "kd-tiket group flex h-full bg-card transition-colors hover:bg-secondary/60",
                    unpaid && "bg-kunyit-muda hover:bg-kunyit-muda/70",
                  )}
                >
                  <span
                    className={cn(
                      "grid w-[4.5rem] shrink-0 place-items-center border-r-2 border-dashed border-garis py-4",
                      dim && "opacity-50 grayscale",
                    )}
                  >
                    <ProductLogo category={first?.product.category?.name} name={first?.productName} size="sm" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1 p-4">
                    <span className="flex items-start justify-between gap-3">
                      <span className="truncate text-label group-hover:text-primary">
                        {first ? presentName(first.productName).title : "Pesanan"}
                        {first && first.quantity > 1 ? ` ×${first.quantity}` : ""}
                      </span>
                      <span className="shrink-0 text-label tabular-nums">{formatRupiah(o.totalAmount)}</span>
                    </span>
                    <span className="text-caption text-muted-foreground">
                      {formatDateTimeWib(o.createdAt)}
                      {o.paymentMethod === "DIRECT_QRIS" ? ", bayar QRIS" : ""}
                      {o.discountAmount > 0n ? `, hemat ${formatRupiah(o.discountAmount)}` : ""}
                    </span>
                    <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                      <span className="font-mono text-caption text-muted-foreground">{o.orderNumber}</span>
                      {unpaid ? (
                        <span className="inline-flex items-center gap-1 rounded-sm bg-kunyit px-2 py-0.5 text-caption font-semibold text-tinta">
                          <QrCode aria-hidden="true" className="size-3.5" /> Bayar sekarang
                        </span>
                      ) : (
                        <OrderStatusBadge status={o.status} />
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={data.page} pageCount={data.pageCount} hrefFor={(n) => qs(group ?? "semua", n)} />
    </div>
  );
}

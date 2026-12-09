import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { ADMIN_ORDER_FILTERS, listAdminOrders, type AdminOrderFilter } from "@/server/orders/queries";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Pesanan" };

const LABEL: Record<AdminOrderFilter, string> = {
  attention: "Perlu dicek",
  refund: "Refund diajukan",
  ALL: "Semua",
  PROCESSING: "Diproses",
  UNKNOWN: "Tidak pasti",
  COMPLETED: "Selesai",
  PARTIAL: "Sebagian",
  FAILED: "Gagal",
};

export default function AdminOrdersPage({ searchParams }: PageProps<"/admin/pesanan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  );
}

async function Orders({ searchParams }: Pick<PageProps<"/admin/pesanan">, "searchParams">) {
  await requirePermission("orders.view");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const raw = one(sp.filter);
  const filter: AdminOrderFilter = (ADMIN_ORDER_FILTERS as readonly string[]).includes(raw ?? "")
    ? (raw as AdminOrderFilter)
    : "ALL";
  const q = one(sp.q)?.slice(0, 100) ?? "";
  const data = await listAdminOrders(filter, Number(one(sp.hal)) || 1, q);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Pesanan</h1>
        <p className="text-body text-muted-foreground">
          &ldquo;Tidak pasti&rdquo; = pengiriman ke supplier terputus. Cek dulu di dashboard HStockPlus
          sebelum menghubungkan nomor pesanan atau merefund; jangan memesan ulang.
        </p>
      </div>
      <form action="/admin/pesanan" className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="q" className="text-caption text-muted-foreground">
            Cari nomor pesanan (KD-…) atau email pelanggan
          </label>
          <Input id="q" name="q" defaultValue={q} maxLength={100} />
        </div>
        <Button type="submit" variant="outline">
          Cari
        </Button>
      </form>
      <nav aria-label="Filter pesanan" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-1 border-b border-border">
          {ADMIN_ORDER_FILTERS.map((f) => (
            <li key={f}>
              <Link
                href={`/admin/pesanan?filter=${f}`}
                aria-current={filter === f ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-label",
                  filter === f
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {LABEL[f]}
                {f === "attention" ? (
                  <span className="rounded-sm bg-secondary px-1.5 text-caption">{data.attention}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Tidak ada pesanan.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-caption">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Pesanan</th>
                <th className="px-3 py-2 font-medium">Produk</th>
                <th className="px-3 py-2 font-medium">Pelanggan</th>
                <th className="px-3 py-2 text-right font-medium">Total · margin</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.items.map((o) => {
                const it = o.items[0];
                const margin = it ? o.totalAmount - it.supplierCost : null;
                return (
                  <tr key={o.orderNumber}>
                    <td className="px-3 py-2">
                      <Link href={`/admin/pesanan/${o.orderNumber}`} className="font-mono underline">
                        {o.orderNumber}
                      </Link>
                      <div className="text-muted-foreground">{formatDateTimeWib(o.createdAt)}</div>
                    </td>
                    <td className="max-w-64 truncate px-3 py-2">
                      {it ? `${presentName(it.productName).title} × ${it.quantity}` : "—"}
                    </td>
                    <td className="px-3 py-2">{o.user.email}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatRupiah(o.totalAmount)}
                      {margin !== null ? (
                        <div className="text-muted-foreground">{formatRupiah(margin)}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <OrderStatusBadge status={o.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        page={data.page}
        pageCount={data.pageCount}
        hrefFor={(n) => `/admin/pesanan?filter=${filter}&hal=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
      />
    </div>
  );
}

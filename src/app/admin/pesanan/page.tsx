import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { cn } from "@/shared/utils";
import { AdminEmpty, AdminHeader, AdminSearch, AdminTabs } from "@/components/admin/ui";
import { requirePermission } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { ADMIN_ORDER_FILTERS, listAdminOrders, type AdminOrderFilter } from "@/server/orders/queries";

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
      <AdminHeader
        title="Pesanan"
        description={
          <>
            &ldquo;Tidak pasti&rdquo; = pengiriman ke supplier terputus. Cek dulu di dashboard HStockPlus
            sebelum menghubungkan nomor pesanan atau merefund; jangan memesan ulang.
          </>
        }
      />
      <div className="flex flex-col gap-3">
        <AdminSearch
          action="/admin/pesanan"
          label="Cari nomor pesanan (KD-…) atau email pelanggan"
          defaultValue={q}
          hidden={{ filter: filter === "ALL" ? undefined : filter }}
        />
        <AdminTabs
          label="Filter pesanan"
          items={ADMIN_ORDER_FILTERS.map((f) => ({
            href: `/admin/pesanan?filter=${f}`,
            label: LABEL[f],
            active: filter === f,
            count: f === "attention" ? data.attention : undefined,
            attention: true,
          }))}
        />
      </div>
      {data.items.length === 0 ? (
        <AdminEmpty
          title={q ? `Tidak ada pesanan yang cocok dengan “${q}”.` : "Tidak ada pesanan di filter ini."}
          body={
            filter === "attention"
              ? "Antrean bersih: tidak ada pesanan yang macet atau tidak pasti."
              : undefined
          }
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-xl border border-garis bg-card md:block">
            <table className="kd-tabel">
              <thead>
                <tr>
                  <th className="px-3 py-2 font-medium">Pesanan</th>
                  <th className="px-3 py-2 font-medium">Produk</th>
                  <th className="px-3 py-2 font-medium">Pelanggan</th>
                  <th className="text-right">Total / margin</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((o) => {
                  const it = o.items[0];
                  const margin = it ? o.totalAmount - it.supplierCost : null;
                  return (
                    <tr key={o.orderNumber}>
                      <td className="px-3 py-2">
                        <Link href={`/admin/pesanan/${o.orderNumber}`} className="font-mono">
                          {o.orderNumber}
                        </Link>
                        <div className="text-caption text-muted-foreground">
                          {formatDateTimeWib(o.createdAt)}
                        </div>
                      </td>
                      <td className="max-w-64 truncate px-3 py-2">
                        {it ? `${presentName(it.productName).title} × ${it.quantity}` : "—"}
                      </td>
                      <td className="px-3 py-2">{o.user.email}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatRupiah(o.totalAmount)}
                        {margin !== null ? (
                          <div
                            className={cn(
                              "text-caption",
                              margin < 0n ? "text-destructive" : "text-hijau-daun",
                            )}
                          >
                            {margin < 0n ? "" : "+"}
                            {formatRupiah(margin)}
                          </div>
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
          <ul className="flex flex-col gap-2 md:hidden">
            {data.items.map((o) => {
              const it = o.items[0];
              return (
                <li key={o.orderNumber}>
                  <Link
                    href={`/admin/pesanan/${o.orderNumber}`}
                    className="flex flex-col gap-1.5 rounded-xl border border-garis bg-card p-4 active:bg-hijau-muda/40"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-mono text-caption font-semibold text-hijau-kedai">
                        {o.orderNumber}
                      </span>
                      <OrderStatusBadge status={o.status} />
                    </span>
                    <span className="truncate text-label font-semibold">
                      {it ? `${presentName(it.productName).title} × ${it.quantity}` : "—"}
                    </span>
                    <span className="flex items-end justify-between gap-2 text-caption text-muted-foreground">
                      <span className="min-w-0 truncate">
                        {o.user.email}
                        <span className="block">{formatDateTimeWib(o.createdAt)}</span>
                      </span>
                      <strong className="text-label text-foreground tabular-nums">
                        {formatRupiah(o.totalAmount)}
                      </strong>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Pagination
        page={data.page}
        pageCount={data.pageCount}
        hrefFor={(n) => `/admin/pesanan?filter=${filter}&hal=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
      />
    </div>
  );
}

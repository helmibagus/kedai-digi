import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { listUserOrders } from "@/server/orders/queries";

export const metadata: Metadata = { title: "Pesanan saya" };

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
  const data = await listUserOrders(user.id, page);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Pesanan saya</h1>
        <p className="text-body text-muted-foreground">
          Data pesanan bisa dibuka kapan saja dari halaman pesanan.
        </p>
      </div>
      {data.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center">
          <p className="text-body text-muted-foreground">Belum ada pesanan.</p>
          <Button asChild>
            <Link href="/produk">Lihat produk</Link>
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {data.items.map((o) => {
            const first = o.items[0];
            return (
              <li key={o.orderNumber}>
                <Link
                  href={`/dashboard/pesanan/${o.orderNumber}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-label">
                      {first ? presentName(first.productName).title : "Pesanan"}
                      {first && first.quantity > 1 ? ` × ${first.quantity}` : ""}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      <span className="font-mono">{o.orderNumber}</span> · {formatDateTimeWib(o.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-label tabular-nums">{formatRupiah(o.totalAmount)}</span>
                    <OrderStatusBadge status={o.status} />
                  </div>
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination
        page={data.page}
        pageCount={data.pageCount}
        hrefFor={(n) => `/dashboard/pesanan?hal=${n}`}
      />
    </div>
  );
}

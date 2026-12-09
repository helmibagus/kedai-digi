import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { Pagination } from "@/components/catalog/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CUSTOMER_FILTERS, listCustomers, type CustomerFilter } from "@/server/admin/customers";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Pelanggan" };

const LABEL: Record<CustomerFilter, string> = {
  all: "Semua",
  suspended: "Ditangguhkan",
  frozen: "Wallet dibekukan",
  unverified: "Belum verifikasi email",
};

export default function CustomersPage({ searchParams }: PageProps<"/admin/pelanggan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customers searchParams={searchParams} />
    </Suspense>
  );
}

async function Customers({ searchParams }: Pick<PageProps<"/admin/pelanggan">, "searchParams">) {
  await requirePermission("customers.view");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const raw = one(sp.filter);
  const filter: CustomerFilter = (CUSTOMER_FILTERS as readonly string[]).includes(raw ?? "")
    ? (raw as CustomerFilter)
    : "all";
  const q = one(sp.q)?.slice(0, 100) ?? "";
  const data = await listCustomers({ filter, q, page: Number(one(sp.hal)) || 1 });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Pelanggan</h1>
        <p className="text-body text-muted-foreground">{data.total} pelanggan sesuai filter.</p>
      </div>
      <form action="/admin/pelanggan" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="filter" value={filter} />
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="q" className="text-caption text-muted-foreground">
            Cari email atau nama
          </label>
          <Input id="q" name="q" defaultValue={q} maxLength={100} />
        </div>
        <Button type="submit" variant="outline">
          Cari
        </Button>
      </form>
      <nav aria-label="Filter pelanggan" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-1 border-b border-border">
          {CUSTOMER_FILTERS.map((f) => (
            <li key={f}>
              <Link
                href={`/admin/pelanggan?filter=${f}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                aria-current={filter === f ? "page" : undefined}
                className={cn(
                  "inline-flex whitespace-nowrap border-b-2 px-3 py-2 text-label",
                  filter === f
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {LABEL[f]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Tidak ada pelanggan.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-caption">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Pelanggan</th>
                <th className="px-3 py-2 font-medium">Bergabung</th>
                <th className="px-3 py-2 text-right font-medium">Pesanan</th>
                <th className="px-3 py-2 text-right font-medium">Saldo</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td className="px-3 py-2">
                    <Link href={`/admin/pelanggan/${u.id}`} className="text-label underline">
                      {u.email}
                    </Link>
                    {u.name ? <div className="text-muted-foreground">{u.name}</div> : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(u.createdAt)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{u._count.orders}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatRupiah(u.wallet?.balance ?? 0n)}
                  </td>
                  <td className="px-3 py-2">
                    <span className="flex flex-wrap gap-1">
                      {u.status === "SUSPENDED" ? <Pill tone="bad">Ditangguhkan</Pill> : <Pill>Aktif</Pill>}
                      {u.wallet?.status === "FROZEN" ? <Pill tone="bad">Wallet beku</Pill> : null}
                      {!u.emailVerifiedAt ? <Pill tone="muted">Belum verifikasi</Pill> : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        page={data.page}
        pageCount={data.pageCount}
        hrefFor={(n) => `/admin/pelanggan?filter=${filter}&hal=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
      />
    </div>
  );
}

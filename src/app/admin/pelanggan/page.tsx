import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { Pagination } from "@/components/catalog/pagination";
import { AdminEmpty, AdminHeader, AdminSearch, AdminTabs } from "@/components/admin/ui";
import { CUSTOMER_FILTERS, listCustomers, type CustomerFilter } from "@/server/admin/customers";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";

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
      <AdminHeader title="Pelanggan" description={`${data.total} pelanggan sesuai filter.`} />
      <div className="flex flex-col gap-3">
        <AdminSearch
          action="/admin/pelanggan"
          label="Cari email atau nama"
          defaultValue={q}
          hidden={{ filter }}
        />
        <AdminTabs
          label="Filter pelanggan"
          items={CUSTOMER_FILTERS.map((f) => ({
            href: `/admin/pelanggan?filter=${f}${q ? `&q=${encodeURIComponent(q)}` : ""}`,
            label: LABEL[f],
            active: filter === f,
          }))}
        />
      </div>
      {data.items.length === 0 ? (
        <AdminEmpty title="Tidak ada pelanggan di filter ini." body={q ? `Pencarian: “${q}”.` : undefined} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-garis bg-card">
          <table className="kd-tabel">
            <thead>
              <tr>
                <th className="px-3 py-2 font-medium">Pelanggan</th>
                <th className="px-3 py-2 font-medium">Bergabung</th>
                <th className="px-3 py-2 text-right font-medium">Pesanan</th>
                <th className="px-3 py-2 text-right font-medium">Saldo</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => (
                <tr key={u.id}>
                  <td>
                    <span className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-hijau-muda text-caption font-bold text-hijau-kedai"
                      >
                        {u.email.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <Link href={`/admin/pelanggan/${u.id}`}>{u.email}</Link>
                        {u.name ? (
                          <span className="block text-caption text-muted-foreground">{u.name}</span>
                        ) : null}
                      </span>
                    </span>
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

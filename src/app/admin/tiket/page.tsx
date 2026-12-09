import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { Pagination } from "@/components/catalog/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib } from "@/shared/format";
import { TICKET_CATEGORY_LABEL, TICKET_PRIORITY_LABEL, TICKET_STATUS_STAFF } from "@/shared/support/rules";
import { listStaffTickets, STAFF_TICKET_FILTERS, type StaffTicketFilter } from "@/server/support/tickets";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Tiket" };

const LABEL: Record<StaffTicketFilter, string> = {
  active: "Perlu ditangani",
  mine: "Milik saya",
  waiting: "Menunggu pelanggan",
  done: "Selesai",
  all: "Semua",
};

export default function TicketsPage({ searchParams }: PageProps<"/admin/tiket">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Tickets searchParams={searchParams} />
    </Suspense>
  );
}

async function Tickets({ searchParams }: Pick<PageProps<"/admin/tiket">, "searchParams">) {
  const user = await requirePermission("tickets.handle");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const raw = one(sp.filter);
  const filter: StaffTicketFilter = (STAFF_TICKET_FILTERS as readonly string[]).includes(raw ?? "")
    ? (raw as StaffTicketFilter)
    : "active";
  const q = one(sp.q)?.slice(0, 100) ?? "";
  const data = await listStaffTickets({ filter, staffId: user.id, q, page: Number(one(sp.hal)) || 1 });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Tiket support</h1>
        <p className="text-body text-muted-foreground">
          Target balasan pertama ≤ 24 jam. Urutan: mendesak, dana, lalu yang paling lama menunggu.
        </p>
      </div>
      <form action="/admin/tiket" className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="q" className="text-caption text-muted-foreground">
            Cari nomor tiket (TCK-…), nomor pesanan (KD-…), atau email
          </label>
          <Input id="q" name="q" defaultValue={q} maxLength={100} />
        </div>
        <Button type="submit" variant="outline">
          Cari
        </Button>
      </form>
      <nav aria-label="Filter tiket" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-1 border-b border-border">
          {STAFF_TICKET_FILTERS.map((f) => (
            <li key={f}>
              <Link
                href={`/admin/tiket?filter=${f}`}
                aria-current={filter === f ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-label",
                  filter === f
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {LABEL[f]}
                {f === "active" ? (
                  <span className="rounded-sm bg-secondary px-1.5 text-caption">{data.activeCount}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Tidak ada tiket.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {data.items.map((t) => (
            <li key={t.ticketNumber}>
              <Link
                href={`/admin/tiket/${t.ticketNumber}`}
                className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-secondary/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label">{t.subject}</p>
                  <p className="text-caption text-muted-foreground">
                    <span className="font-mono">{t.ticketNumber}</span> · {t.user.email} ·{" "}
                    {TICKET_CATEGORY_LABEL[t.category]} · {t._count.messages} pesan · diperbarui{" "}
                    {formatDateTimeWib(t.updatedAt)}
                    {t.assignedTo ? ` · ${t.assignedTo.name ?? t.assignedTo.email}` : " · belum ditugaskan"}
                  </p>
                </div>
                <span className="flex flex-wrap gap-1">
                  {t.priority !== "NORMAL" ? (
                    <Pill tone="bad">{TICKET_PRIORITY_LABEL[t.priority]}</Pill>
                  ) : null}
                  <Pill tone={t.status === "RESOLVED" || t.status === "CLOSED" ? "muted" : undefined}>
                    {TICKET_STATUS_STAFF[t.status]}
                  </Pill>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={data.page}
        pageCount={data.pageCount}
        hrefFor={(n) => `/admin/tiket?filter=${filter}&hal=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
      />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { Pagination } from "@/components/catalog/pagination";
import { AdminEmpty, AdminHeader, AdminSearch, AdminTabs } from "@/components/admin/ui";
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
      <AdminHeader
        title="Tiket support"
        description="Target balasan pertama ≤ 24 jam. Urutan: mendesak, dana, lalu yang paling lama menunggu."
      />
      <div className="flex flex-col gap-3">
        <AdminSearch
          action="/admin/tiket"
          label="Cari nomor tiket (TCK-…), nomor pesanan (KD-…), atau email"
          defaultValue={q}
        />
        <AdminTabs
          label="Filter tiket"
          items={STAFF_TICKET_FILTERS.map((f) => ({
            href: `/admin/tiket?filter=${f}`,
            label: LABEL[f],
            active: filter === f,
            count: f === "active" ? data.activeCount : undefined,
            attention: true,
          }))}
        />
      </div>
      {data.items.length === 0 ? (
        <AdminEmpty
          title={
            filter === "active" ? "Tidak ada tiket yang perlu ditangani." : "Tidak ada tiket di filter ini."
          }
          body={q ? `Pencarian: “${q}”.` : undefined}
        />
      ) : (
        <ul className="overflow-hidden rounded-xl border border-garis bg-card">
          {data.items.map((t) => {
            const urgent = t.priority !== "NORMAL";
            const done = t.status === "RESOLVED" || t.status === "CLOSED";
            return (
              <li key={t.ticketNumber} className="border-b border-garis last:border-b-0">
                <Link
                  href={`/admin/tiket/${t.ticketNumber}`}
                  className={cn(
                    "relative flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-hijau-muda/40 sm:gap-4 sm:px-5",
                    urgent &&
                      "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-destructive",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 grid size-9 shrink-0 place-items-center rounded-full text-label font-bold",
                      done ? "bg-krem text-muted-foreground" : "bg-hijau-kedai text-kunyit",
                    )}
                  >
                    {t.user.email.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <span
                        className={cn("min-w-0 truncate text-label", done ? "font-medium" : "font-semibold")}
                      >
                        {t.subject}
                      </span>
                      <span className="flex shrink-0 flex-wrap gap-1">
                        {urgent ? <Pill tone="bad">{TICKET_PRIORITY_LABEL[t.priority]}</Pill> : null}
                        <Pill tone={done ? "muted" : t.status === "WAITING_CUSTOMER" ? "wait" : "ok"}>
                          {TICKET_STATUS_STAFF[t.status]}
                        </Pill>
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-caption text-muted-foreground">
                      <span className="font-mono text-foreground">{t.ticketNumber}</span>
                      <span>{t.user.email}</span>
                      <span>{TICKET_CATEGORY_LABEL[t.category]}</span>
                      <span>{t._count.messages} pesan</span>
                      <span>Diperbarui {formatDateTimeWib(t.updatedAt)}</span>
                      <span className={t.assignedTo ? "" : "text-warning"}>
                        {t.assignedTo
                          ? `Ditangani ${t.assignedTo.name ?? t.assignedTo.email}`
                          : "Belum ditugaskan"}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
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

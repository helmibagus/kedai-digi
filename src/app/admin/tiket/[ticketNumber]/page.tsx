import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { StaffReply } from "@/components/support/staff-reply";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib } from "@/shared/format";
import {
  CANNED_RESPONSES,
  TICKET_CATEGORY_LABEL,
  TICKET_PRIORITY_LABEL,
  TICKET_STATUS_STAFF,
} from "@/shared/support/rules";
import { getStaffTicket, listTicketHandlers, TICKET_NUMBER_RE } from "@/server/support/tickets";
import { cn } from "@/shared/utils";
import { staffReplyAction, updateTicketAction } from "../actions";

export const metadata: Metadata = { title: "Detail tiket" };

const NOTICE: Record<string, string> = {
  terkirim: "Balasan terkirim; pelanggan diberi tahu lewat email.",
  catatan: "Catatan internal disimpan.",
  diperbarui: "Tiket diperbarui.",
};

export default function StaffTicketPage({ params, searchParams }: PageProps<"/admin/tiket/[ticketNumber]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StaffTicket params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function StaffTicket({ params, searchParams }: PageProps<"/admin/tiket/[ticketNumber]">) {
  await requirePermission("tickets.handle");
  const { ticketNumber } = await params;
  if (!TICKET_NUMBER_RE.test(ticketNumber)) notFound();
  const [t, handlers] = await Promise.all([getStaffTicket(ticketNumber), listTicketHandlers()]);
  if (!t) notFound();
  const sp = await searchParams;
  const pesan = Array.isArray(sp.pesan) ? sp.pesan[0] : sp.pesan;

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/admin/tiket" className="text-caption text-muted-foreground hover:underline">
          ← Tiket
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-h2">{t.subject}</h1>
          {t.priority !== "NORMAL" ? <Pill tone="bad">{TICKET_PRIORITY_LABEL[t.priority]}</Pill> : null}
          <Pill>{TICKET_STATUS_STAFF[t.status]}</Pill>
        </div>
        <p className="text-caption text-muted-foreground">
          <span className="font-mono">{t.ticketNumber}</span> · {TICKET_CATEGORY_LABEL[t.category]} · dibuat{" "}
          {formatDateTimeWib(t.createdAt)} · balasan pertama{" "}
          {t.firstResponseAt ? formatDateTimeWib(t.firstResponseAt) : "belum"}
        </p>
      </div>
      {pesan ? (
        <Alert variant={NOTICE[pesan] ? "success" : "warning"}>{NOTICE[pesan] ?? pesan.slice(0, 200)}</Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex flex-col gap-4">
          <ol className="flex flex-col gap-3">
            {t.messages.map((m) => {
              const customer = m.authorId === t.user.id;
              return (
                <li
                  key={m.id}
                  className={cn(
                    "flex flex-col gap-1 rounded-lg border px-4 py-3",
                    m.isInternal
                      ? "border-dashed border-warning/60 bg-warning-surface/40"
                      : customer
                        ? "border-border bg-card"
                        : "border-primary/30 bg-secondary",
                  )}
                >
                  <p className="text-caption text-muted-foreground">
                    {m.isInternal ? "Catatan internal · " : ""}
                    {customer ? "Pelanggan" : (m.author.name ?? m.author.email)} ·{" "}
                    {formatDateTimeWib(m.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-body">{m.body}</p>
                </li>
              );
            })}
          </ol>
          <section className="rounded-lg border border-border bg-card p-4">
            <StaffReply ticketNumber={t.ticketNumber} canned={CANNED_RESPONSES} action={staffReplyAction} />
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 text-body">
            <h2 className="text-label">Pelanggan</h2>
            <Link href={`/admin/pelanggan/${t.user.id}`} className="break-all underline">
              {t.user.email}
            </Link>
            {t.order ? (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/pesanan/${t.order.orderNumber}`}
                  className="font-mono text-caption underline"
                >
                  {t.order.orderNumber}
                </Link>
                <OrderStatusBadge status={t.order.status} />
              </div>
            ) : (
              <p className="text-caption text-muted-foreground">Tidak terkait pesanan</p>
            )}
          </section>
          <form
            action={updateTicketAction}
            className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
          >
            <input type="hidden" name="ticketNumber" value={t.ticketNumber} />
            <Select label="Status" name="status" value={t.status} options={TICKET_STATUS_STAFF} />
            <Select label="Prioritas" name="priority" value={t.priority} options={TICKET_PRIORITY_LABEL} />
            <Select
              label="Ditugaskan ke"
              name="assignedToId"
              value={t.assignedToId ?? ""}
              options={{
                "": "Belum ditugaskan",
                ...Object.fromEntries(handlers.map((h) => [h.id, h.name ?? h.email])),
              }}
            />
            <Button type="submit" variant="outline" size="sm" className="w-fit">
              Simpan
            </Button>
          </form>
        </aside>
      </div>
    </div>
  );
}

function Select({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value: string;
  options: Record<string, string>;
}) {
  return (
    <label className="flex flex-col gap-1 text-caption text-muted-foreground">
      {label}
      <select
        name={name}
        defaultValue={value}
        className="h-10 rounded-md border border-input bg-background px-2 text-body text-foreground"
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}

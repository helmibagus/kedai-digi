import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { StaffReply } from "@/components/support/staff-reply";
import { AdminHeader } from "@/components/admin/ui";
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
    <div className="flex flex-col gap-6">
      <AdminHeader
        back={{ href: "/admin/tiket", label: "Semua tiket" }}
        title={t.subject}
        meta={
          <>
            {t.priority !== "NORMAL" ? <Pill tone="bad">{TICKET_PRIORITY_LABEL[t.priority]}</Pill> : null}
            <Pill tone={t.status === "RESOLVED" || t.status === "CLOSED" ? "muted" : "ok"}>
              {TICKET_STATUS_STAFF[t.status]}
            </Pill>
            <span className="rounded-md bg-card px-1.5 py-0.5 font-mono text-caption ring-1 ring-garis">
              {t.ticketNumber}
            </span>
            <span className="text-caption text-muted-foreground">{TICKET_CATEGORY_LABEL[t.category]}</span>
            <span className="text-caption text-muted-foreground">
              Dibuat {formatDateTimeWib(t.createdAt)}
            </span>
            <span
              className={cn(
                "text-caption",
                t.firstResponseAt ? "text-muted-foreground" : "font-semibold text-warning",
              )}
            >
              Balasan pertama {t.firstResponseAt ? formatDateTimeWib(t.firstResponseAt) : "belum ada"}
            </span>
          </>
        }
      />
      {pesan ? (
        <Alert variant={NOTICE[pesan] ? "success" : "warning"}>{NOTICE[pesan] ?? pesan.slice(0, 200)}</Alert>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <ol className="flex flex-col gap-4">
            {t.messages.map((m) => {
              const customer = m.authorId === t.user.id;
              const who = customer ? "Pelanggan" : (m.author.name ?? m.author.email);
              if (m.isInternal) {
                return (
                  <li
                    key={m.id}
                    className="flex flex-col gap-1 rounded-lg border-2 border-dashed border-kunyit/70 bg-kunyit-muda px-4 py-3"
                  >
                    <p className="text-caption font-semibold text-warning">
                      Catatan internal, {who}, {formatDateTimeWib(m.createdAt)}
                    </p>
                    <p className="text-body break-words whitespace-pre-wrap">{m.body}</p>
                  </li>
                );
              }
              return (
                <li key={m.id} className={cn("flex items-end gap-2.5", !customer && "flex-row-reverse")}>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full text-caption font-bold",
                      customer ? "bg-card text-hijau-kedai ring-1 ring-garis" : "bg-hijau-kedai text-kunyit",
                    )}
                  >
                    {(customer ? t.user.email : who).charAt(0).toUpperCase()}
                  </span>
                  <div
                    className={cn(
                      "flex max-w-[85%] min-w-0 flex-col gap-1 rounded-2xl px-4 py-3",
                      customer
                        ? "rounded-bl-sm border border-garis bg-card"
                        : "rounded-br-sm bg-hijau-kedai text-putih",
                    )}
                  >
                    <p className={cn("text-caption", customer ? "text-muted-foreground" : "text-putih/75")}>
                      {who}, {formatDateTimeWib(m.createdAt)}
                    </p>
                    <p className="text-body break-words whitespace-pre-wrap">{m.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          <section className="rounded-xl border border-garis bg-card p-4 sm:p-5">
            <StaffReply ticketNumber={t.ticketNumber} canned={CANNED_RESPONSES} action={staffReplyAction} />
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-8">
          <section className="flex flex-col gap-2 rounded-xl border border-garis bg-card p-4 text-body">
            <h2 className="text-label font-semibold">Pelanggan</h2>
            <Link
              href={`/admin/pelanggan/${t.user.id}`}
              className="font-semibold break-all text-hijau-kedai hover:underline"
            >
              {t.user.email}
            </Link>
            {t.order ? (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/pesanan/${t.order.orderNumber}`}
                  className="rounded-md bg-krem px-1.5 py-0.5 font-mono text-caption hover:underline"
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
            className="flex flex-col gap-3 rounded-xl border border-garis bg-card p-4"
          >
            <h2 className="text-label font-semibold">Tangani tiket</h2>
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
            <Button type="submit" size="sm" className="w-full">
              Simpan perubahan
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
        className="h-10 rounded-lg border border-garis bg-card px-2.5 text-body text-foreground focus-visible:border-hijau-kedai focus-visible:outline-none"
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

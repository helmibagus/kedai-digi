import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { MessageField } from "@/components/support/message-field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { formatDateTimeWib } from "@/shared/format";
import { TICKET_CATEGORY_LABEL, TICKET_STATUS_LABEL } from "@/shared/support/rules";
import { getCustomerTicket, TICKET_NUMBER_RE } from "@/server/support/tickets";
import { cn } from "@/shared/utils";
import { closeTicketAction, replyTicketAction } from "../actions";

export const metadata: Metadata = { title: "Tiket", robots: { index: false } };

const NOTICE: Record<string, string> = {
  dibuat: "Tiket terkirim. Kami akan membalas di sini dan memberi tahu lewat email.",
  terkirim: "Balasan terkirim.",
  ditutup: "Tiket ditutup. Terima kasih!",
};

export default function TicketPage({ params, searchParams }: PageProps<"/dashboard/bantuan/[ticketNumber]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Ticket params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Ticket({ params, searchParams }: PageProps<"/dashboard/bantuan/[ticketNumber]">) {
  const user = await requireUser("/dashboard/bantuan");
  const { ticketNumber } = await params;
  if (!TICKET_NUMBER_RE.test(ticketNumber)) notFound();
  const t = await getCustomerTicket(ticketNumber, user.id);
  if (!t) notFound();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const pesan = one(sp.pesan);
  const galat = one(sp.galat)?.slice(0, 300);
  const closed = t.status === "CLOSED";

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href="/dashboard/bantuan"
          className="inline-flex w-fit items-center gap-1 text-label text-muted-foreground hover:text-primary"
        >
          <ChevronLeft aria-hidden="true" className="size-4" /> Bantuan
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-h2 leading-tight">{t.subject}</h1>
          <span
            className={cn(
              "shrink-0 rounded-full px-3 py-1 text-label",
              t.status === "WAITING_CUSTOMER"
                ? "bg-kunyit text-tinta"
                : t.status === "RESOLVED" || t.status === "CLOSED"
                  ? "bg-muted text-muted-foreground"
                  : "bg-secondary text-primary",
            )}
          >
            {TICKET_STATUS_LABEL[t.status]}
          </span>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
          <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-secondary-foreground">
            {TICKET_CATEGORY_LABEL[t.category]}
          </span>
          <span className="font-mono">{t.ticketNumber}</span>
          {t.order ? (
            <Link href={`/dashboard/pesanan/${t.order.orderNumber}`} className="font-mono underline">
              {t.order.orderNumber}
            </Link>
          ) : null}
        </p>
      </div>
      {pesan && NOTICE[pesan] ? <Alert variant="success">{NOTICE[pesan]}</Alert> : null}
      {galat ? <Alert variant="warning">{galat}</Alert> : null}

      <ol className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-kartu sm:p-6">
        {t.messages.map((m) => {
          const mine = m.authorId === user.id;
          return (
            <li key={m.id} className={cn("flex items-end gap-2", mine ? "flex-row-reverse" : "flex-row")}>
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full text-caption font-bold",
                  mine ? "bg-kunyit text-tinta" : "bg-hijau-kedai text-putih",
                )}
              >
                {mine ? "K" : "KD"}
              </span>
              <div
                className={cn(
                  "flex max-w-[80%] flex-col gap-1 px-4 py-3",
                  mine
                    ? "rounded-2xl rounded-br-sm bg-kunyit-muda"
                    : "rounded-2xl rounded-bl-sm bg-hijau-kedai text-putih",
                )}
              >
                <p className={cn("text-caption", mine ? "text-muted-foreground" : "text-putih/75")}>
                  {mine ? "Kamu" : "Tim Kedai Digi"}, {formatDateTimeWib(m.createdAt)}
                </p>
                <p className="whitespace-pre-wrap break-words text-body">{m.body}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {closed ? (
        <p className="text-body text-muted-foreground">
          Tiket ini sudah ditutup.{" "}
          <Link href="/dashboard/bantuan/baru" className="underline">
            Buat tiket baru
          </Link>{" "}
          bila masih ada kendala.
        </p>
      ) : (
        <>
          <form
            action={replyTicketAction}
            className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-kartu sm:p-5"
          >
            <input type="hidden" name="ticketNumber" value={t.ticketNumber} />
            <MessageField id="reply" label="Balas" rows={4} />
            <Button type="submit" className="w-fit">
              Kirim balasan
            </Button>
          </form>
          <form action={closeTicketAction}>
            <input type="hidden" name="ticketNumber" value={t.ticketNumber} />
            <Button type="submit" variant="ghost" size="sm">
              Masalah sudah beres, tutup tiket
            </Button>
          </form>
        </>
      )}
    </div>
  );
}

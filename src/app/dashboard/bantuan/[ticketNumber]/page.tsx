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
      <div className="flex flex-col gap-2">
        <Link href="/dashboard/bantuan" className="text-caption text-muted-foreground hover:underline">
          ← Bantuan
        </Link>
        <h1 className="text-h2">{t.subject}</h1>
        <p className="text-caption text-muted-foreground">
          <span className="font-mono">{t.ticketNumber}</span> · {TICKET_CATEGORY_LABEL[t.category]}
          {t.order ? (
            <>
              {" · "}
              <Link href={`/dashboard/pesanan/${t.order.orderNumber}`} className="font-mono underline">
                {t.order.orderNumber}
              </Link>
            </>
          ) : null}{" "}
          · {TICKET_STATUS_LABEL[t.status]}
        </p>
      </div>
      {pesan && NOTICE[pesan] ? <Alert variant="success">{NOTICE[pesan]}</Alert> : null}
      {galat ? <Alert variant="warning">{galat}</Alert> : null}

      <ol className="flex flex-col gap-3">
        {t.messages.map((m) => {
          const mine = m.authorId === user.id;
          return (
            <li
              key={m.id}
              className={cn(
                "flex max-w-[85%] flex-col gap-1 rounded-lg border px-4 py-3",
                mine ? "self-end border-border bg-card" : "self-start border-primary/30 bg-secondary",
              )}
            >
              <p className="text-caption text-muted-foreground">
                {mine ? "Kamu" : "Tim Kedai Digi"} · {formatDateTimeWib(m.createdAt)}
              </p>
              <p className="whitespace-pre-wrap break-words text-body">{m.body}</p>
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
            className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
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

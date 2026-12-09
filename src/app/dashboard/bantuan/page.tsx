import { ChevronRight, MessageSquarePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { formatDateTimeWib } from "@/shared/format";
import { TICKET_CATEGORY_LABEL, TICKET_STATUS_LABEL } from "@/shared/support/rules";
import { listCustomerTickets } from "@/server/support/tickets";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Bantuan" };

export default function HelpPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Help />
    </Suspense>
  );
}

async function Help() {
  const user = await requireUser("/dashboard/bantuan");
  const tickets = await listCustomerTickets(user.id);
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Bantuan</h1>
          <p className="text-body text-muted-foreground">
            Tiket dibalas maksimal 1×24 jam pada jam operasional. Masalah dana kami dahulukan.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/bantuan/baru">
            <MessageSquarePlus aria-hidden="true" /> Buat tiket
          </Link>
        </Button>
      </div>
      {tickets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Belum ada tiket. Ada kendala dengan pesanan atau deposit? Buat tiket dan sertakan nomor pesanannya.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {tickets.map((t) => (
            <li key={t.ticketNumber}>
              <Link
                href={`/dashboard/bantuan/${t.ticketNumber}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label">{t.subject}</p>
                  <p className="text-caption text-muted-foreground">
                    <span className="font-mono">{t.ticketNumber}</span> · {TICKET_CATEGORY_LABEL[t.category]}
                    {t.order ? ` · ${t.order.orderNumber}` : ""} · {formatDateTimeWib(t.updatedAt)}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-sm px-2 py-0.5 text-caption",
                    t.status === "WAITING_CUSTOMER"
                      ? "bg-warning-surface text-warning"
                      : t.status === "RESOLVED" || t.status === "CLOSED"
                        ? "bg-muted text-muted-foreground"
                        : "bg-secondary text-primary",
                  )}
                >
                  {TICKET_STATUS_LABEL[t.status]}
                </span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

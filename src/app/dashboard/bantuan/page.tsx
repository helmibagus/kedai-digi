import { ChevronRight, Clock, LifeBuoy, MessageSquarePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { EmptyState, PageHeader } from "@/components/account/page-header";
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

const TONE: Record<string, string> = {
  WAITING_CUSTOMER: "border-kunyit",
  OPEN: "border-hijau-daun",
  IN_PROGRESS: "border-hijau-daun",
  RESOLVED: "border-garis",
  CLOSED: "border-garis",
};

async function Help() {
  const user = await requireUser("/dashboard/bantuan");
  const tickets = await listCustomerTickets(user.id);
  const waiting = tickets.filter((t) => t.status === "WAITING_CUSTOMER").length;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={LifeBuoy}
        title="Bantuan"
        description="Tiket dibalas maksimal 1×24 jam pada jam operasional. Masalah dana kami dahulukan."
        actions={
          <Button asChild>
            <Link href="/dashboard/bantuan/baru">
              <MessageSquarePlus aria-hidden="true" /> Buat tiket
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="tiket" className="flex flex-col gap-3">
          <h2 id="tiket" className="text-h3">
            Tiket kamu
            {waiting ? (
              <span className="ml-2 rounded-full bg-kunyit px-2 py-0.5 align-middle text-caption font-semibold text-tinta">
                {waiting} menunggu balasanmu
              </span>
            ) : null}
          </h2>
          {tickets.length === 0 ? (
            <EmptyState
              title="Belum ada tiket"
              body="Ada kendala dengan pesanan atau isi saldo? Buat tiket dan sertakan nomor pesanannya."
              action={
                <Button asChild>
                  <Link href="/dashboard/bantuan/baru">Buat tiket</Link>
                </Button>
              }
            />
          ) : (
            <ul className="flex flex-col gap-2">
              {tickets.map((t) => (
                <li key={t.ticketNumber}>
                  <Link
                    href={`/dashboard/bantuan/${t.ticketNumber}`}
                    className={cn(
                      "flex items-center gap-4 rounded-2xl border-l-4 bg-card px-4 py-4 shadow-kartu transition-colors hover:bg-secondary/50",
                      TONE[t.status],
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-label">{t.subject}</span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground">
                        <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-secondary-foreground">
                          {TICKET_CATEGORY_LABEL[t.category]}
                        </span>
                        <span className="font-mono">{t.ticketNumber}</span>
                        {t.order ? <span className="font-mono">{t.order.orderNumber}</span> : null}
                        <span>{formatDateTimeWib(t.updatedAt)}</span>
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-sm px-2 py-0.5 text-caption",
                        t.status === "WAITING_CUSTOMER"
                          ? "bg-kunyit text-tinta"
                          : t.status === "RESOLVED" || t.status === "CLOSED"
                            ? "bg-muted text-muted-foreground"
                            : "bg-secondary text-primary",
                      )}
                    >
                      {TICKET_STATUS_LABEL[t.status]}
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="hidden size-4 text-muted-foreground sm:block"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <div className="relative overflow-hidden rounded-2xl bg-hijau-kedai p-5 text-putih shadow-kartu">
            <div
              aria-hidden="true"
              className="motif-tenda absolute inset-x-0 top-0 h-3 opacity-25 [--tenda-size:24px]"
            />
            <p className="mt-2 flex items-center gap-2 text-label">
              <Clock aria-hidden="true" className="size-4 text-kunyit" /> Waktu balas
            </p>
            <p className="mt-1 text-h2">Maks. 1×24 jam</p>
            <p className="text-caption text-putih/75">
              Pada jam operasional. Tiket soal dana (saldo, refund) dibalas lebih dulu.
            </p>
          </div>
          <div className="rounded-2xl bg-card p-5 shadow-kartu">
            <p className="text-label">Coba cek dulu</p>
            <ul className="mt-2 flex flex-col">
              {[
                { href: "/dashboard/pesanan?status=proses", label: "Pesanan masih diproses" },
                { href: "/dashboard/deposit/history", label: "Saldo belum masuk" },
                { href: "/kebijakan-refund", label: "Cara refund bekerja" },
                { href: "/faq", label: "Semua pertanyaan umum" },
              ].map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="flex min-h-11 items-center justify-between gap-2 border-b border-border text-body last:border-0 hover:text-primary"
                  >
                    {l.label}
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

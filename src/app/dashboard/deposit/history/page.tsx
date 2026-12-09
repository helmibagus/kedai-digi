import { History as HistoryIcon, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { EmptyState, PageHeader } from "@/components/account/page-header";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/catalog/pagination";
import { requireUser } from "@/server/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";
import { DEPOSIT_STATUS } from "@/server/wallet/labels";
import { listUserDeposits } from "@/server/wallet/queries";

export const metadata: Metadata = { title: "Riwayat deposit" };

export default function DepositHistoryPage({ searchParams }: PageProps<"/dashboard/deposit/history">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <History searchParams={searchParams} />
    </Suspense>
  );
}

async function History({ searchParams }: Pick<PageProps<"/dashboard/deposit/history">, "searchParams">) {
  const user = await requireUser("/dashboard/deposit/history");
  const sp = await searchParams;
  const page = Number(Array.isArray(sp.hal) ? sp.hal[0] : sp.hal) || 1;
  const { items, page: p, pageCount } = await listUserDeposits(user.id, page);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={HistoryIcon}
        title="Riwayat isi saldo"
        description="Setiap pembayaran QRIS untuk isi saldo atau pesanan langsung."
        actions={
          <Button asChild>
            <Link href="/dashboard/deposit">
              <Plus aria-hidden="true" /> Isi saldo
            </Link>
          </Button>
        }
      />
      {items.length === 0 ? (
        <EmptyState
          title="Belum ada riwayat isi saldo"
          body="Isi saldo lewat QRIS dari aplikasi bank atau e-wallet apa pun."
          action={
            <Button asChild>
              <Link href="/dashboard/deposit">Isi saldo</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((d) => {
            const s = DEPOSIT_STATUS[d.status];
            const tone = d.reviewFlag ? "bad" : s.tone;
            return (
              <li key={d.id}>
                <Link
                  href={`/dashboard/deposit/${d.id}`}
                  className={cn(
                    "flex h-full flex-col gap-3 rounded-2xl border-l-4 bg-card p-4 shadow-kartu transition-colors hover:bg-secondary/50",
                    tone === "ok" && "border-hijau-daun",
                    tone === "wait" && "border-kunyit",
                    tone === "bad" && "border-destructive",
                    tone === "muted" && "border-garis",
                  )}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="text-h3 tabular-nums">{formatRupiah(d.amount)}</span>
                    <span
                      className={cn(
                        "shrink-0 rounded-sm px-2 py-0.5 text-caption",
                        tone === "ok" && "bg-secondary text-primary",
                        tone === "wait" && "bg-warning-surface text-warning",
                        tone === "bad" && "bg-destructive/10 text-destructive",
                        tone === "muted" && "bg-muted text-muted-foreground",
                      )}
                    >
                      {d.reviewFlag ? "Ditinjau admin" : s.label}
                    </span>
                  </span>
                  <span className="flex flex-col text-caption text-muted-foreground">
                    <span>{formatDateTimeWib(d.createdAt)}</span>
                    <span className="font-mono">{d.payment?.reference ?? d.id.slice(0, 8)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={p} pageCount={pageCount} hrefFor={(n) => `/dashboard/deposit/history?hal=${n}`} />
    </div>
  );
}

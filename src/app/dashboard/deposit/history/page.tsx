import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-h1">Riwayat deposit</h1>
        <Link href="/dashboard/deposit" className="text-label text-primary hover:underline">
          Deposit baru
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Belum ada deposit.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {items.map((d) => {
            const s = DEPOSIT_STATUS[d.status];
            return (
              <li key={d.id}>
                <Link
                  href={`/dashboard/deposit/${d.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/50"
                >
                  <div>
                    <p className="text-label tabular-nums">{formatRupiah(d.amount)}</p>
                    <p className="text-caption text-muted-foreground">
                      {formatDateTimeWib(d.createdAt)} ·{" "}
                      <span className="font-mono">{d.payment?.reference ?? d.id.slice(0, 8)}</span>
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-sm px-2 py-0.5 text-caption",
                      s.tone === "ok" && "bg-secondary text-primary",
                      s.tone === "wait" && "bg-warning-surface text-warning",
                      s.tone === "bad" && "bg-destructive/10 text-destructive",
                      s.tone === "muted" && "bg-muted text-muted-foreground",
                    )}
                  >
                    {d.reviewFlag ? "Ditinjau admin" : s.label}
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

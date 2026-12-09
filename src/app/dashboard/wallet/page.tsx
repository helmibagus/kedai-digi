import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TxList } from "@/components/wallet/tx-list";
import { requireUser } from "@/server/auth/session";
import { formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";
import { TX_LABEL } from "@/server/wallet/labels";
import { getWalletView, parseTxType, TX_TYPES } from "@/server/wallet/queries";

export const metadata: Metadata = { title: "Saldo" };

export default function WalletPage({ searchParams }: PageProps<"/dashboard/wallet">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WalletContent searchParams={searchParams} />
    </Suspense>
  );
}

async function WalletContent({ searchParams }: Pick<PageProps<"/dashboard/wallet">, "searchParams">) {
  const user = await requireUser("/dashboard/wallet");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const type = parseTxType(one(sp.jenis));
  const page = Number(one(sp.hal)) || 1;
  const view = await getWalletView(user.id, { page, type });
  const href = (over: { jenis?: string | null; hal?: number }) => {
    const p = new URLSearchParams();
    const jenis = over.jenis === undefined ? type : over.jenis;
    if (jenis) p.set("jenis", jenis);
    if (over.hal && over.hal > 1) p.set("hal", String(over.hal));
    const qs = p.toString();
    return qs ? `/dashboard/wallet?${qs}` : "/dashboard/wallet";
  };

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1">Saldo</h1>

      <section className="flex flex-col gap-4 rounded-lg bg-primary p-6 text-primary-foreground sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-label font-normal opacity-85">Saldo tersedia</p>
          <p className="text-display font-bold tabular-nums" data-testid="wallet-balance">
            {formatRupiah(view.wallet?.balance ?? 0n)}
          </p>
          <p className="mt-1 max-w-md text-caption opacity-85">
            Saldo hanya bisa dipakai untuk belanja di Kedai Digi dan tidak dapat dicairkan, kecuali lewat
            refund sesuai Kebijakan Refund.
          </p>
        </div>
        <Button asChild variant="accent" size="lg">
          <Link href="/dashboard/deposit">
            <Plus aria-hidden="true" /> Deposit
          </Link>
        </Button>
      </section>

      {view.wallet?.status === "FROZEN" ? (
        <Alert variant="warning" role="status">
          Saldo sedang dibekukan untuk peninjauan, sehingga belum bisa dipakai belanja. Hubungi kami lewat
          halaman Kontak bila ada pertanyaan.
        </Alert>
      ) : null}

      <section aria-labelledby="mutasi" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="mutasi" className="text-h2">
            Mutasi saldo
          </h2>
          <Link href="/dashboard/deposit/history" className="text-label text-primary hover:underline">
            Riwayat deposit
          </Link>
        </div>
        <nav aria-label="Filter jenis mutasi" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-2">
            {[null, ...TX_TYPES].map((t) => (
              <li key={t ?? "semua"}>
                <Link
                  href={href({ jenis: t, hal: 1 })}
                  aria-current={(t ?? undefined) === type ? "true" : undefined}
                  className={cn(
                    "inline-flex whitespace-nowrap rounded-full border px-3 py-1.5 text-label",
                    (t ?? undefined) === type
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:bg-secondary",
                  )}
                >
                  {t ? TX_LABEL[t] : "Semua"}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <TxList items={view.items} />
        <Pagination page={view.page} pageCount={view.pageCount} hrefFor={(p) => href({ hal: p })} />
      </section>
    </div>
  );
}

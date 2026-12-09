import { ArrowDownLeft, ArrowUpRight, History, Plus, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState, FilterChips, PageHeader } from "@/components/account/page-header";
import { TX_CUSTOMER, TxTimeline } from "@/components/wallet/tx-timeline";
import { requireUser } from "@/server/auth/session";
import { formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";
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

  const balance = view.wallet?.balance ?? 0n;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        icon={Wallet}
        title="Saldo"
        description="Semua uang masuk dan keluar dari saldo Kedai Digi kamu."
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard/deposit/history">
              <History aria-hidden="true" /> Riwayat isi saldo
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="relative flex flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-hijau-kedai p-6 text-putih shadow-kartu">
          <div
            aria-hidden="true"
            className="motif-tenda absolute inset-x-0 top-0 h-4 opacity-25 [--tenda-size:32px]"
          />
          <div className="pt-2">
            <p className="text-caption text-putih/75">Saldo tersedia</p>
            <p className="text-display tabular-nums" data-testid="wallet-balance">
              {formatRupiah(balance)}
            </p>
            <p className="mt-1 max-w-sm text-caption text-putih/75">
              Untuk belanja di Kedai Digi, tidak dapat dicairkan kecuali lewat refund sesuai Kebijakan Refund.
            </p>
          </div>
          <Button asChild variant="accent" size="lg" className="w-fit">
            <Link href="/dashboard/deposit">
              <Plus aria-hidden="true" /> Isi saldo
            </Link>
          </Button>
        </section>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-1">
          <MonthStat
            label="Masuk bulan ini"
            value={view.month.in}
            icon={ArrowDownLeft}
            tone="bg-secondary text-hijau-daun"
            sign="+"
          />
          <MonthStat
            label="Keluar bulan ini"
            value={view.month.out}
            icon={ArrowUpRight}
            tone="bg-kunyit-muda text-tinta"
            sign="−"
          />
        </div>
      </div>

      {view.wallet?.status === "FROZEN" ? (
        <Alert variant="warning" role="status">
          Saldo sedang dibekukan untuk peninjauan, sehingga belum bisa dipakai belanja. Hubungi kami lewat
          halaman Bantuan bila ada pertanyaan.
        </Alert>
      ) : null}

      <section aria-labelledby="mutasi" className="flex flex-col gap-4">
        <h2 id="mutasi" className="text-h2">
          Mutasi saldo
        </h2>
        <FilterChips
          label="Filter jenis mutasi"
          items={[null, ...TX_TYPES].map((t) => ({
            href: href({ jenis: t, hal: 1 }),
            label: t ? TX_CUSTOMER[t].label : "Semua",
            active: (t ?? undefined) === type,
          }))}
        />
        {view.items.length ? (
          <TxTimeline items={view.items} />
        ) : (
          <EmptyState
            title={type ? "Tidak ada mutasi jenis ini" : "Belum ada mutasi saldo"}
            body={
              type
                ? undefined
                : "Isi saldo pertama lewat QRIS, atau bayar langsung dengan QRIS saat checkout."
            }
            action={
              <Button asChild variant="outline">
                <Link href={type ? "/dashboard/wallet" : "/dashboard/deposit"}>
                  {type ? "Lihat semua" : "Isi saldo"}
                </Link>
              </Button>
            }
          />
        )}
        <Pagination page={view.page} pageCount={view.pageCount} hrefFor={(p) => href({ hal: p })} />
      </section>
    </div>
  );
}

function MonthStat({
  label,
  value,
  icon: Icon,
  tone,
  sign,
}: {
  label: string;
  value: bigint;
  icon: typeof Plus;
  tone: string;
  sign: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-card p-5 shadow-kartu">
      <span aria-hidden="true" className={cn("grid size-12 shrink-0 place-items-center rounded-xl", tone)}>
        <Icon className="size-6" />
      </span>
      <div className="min-w-0">
        <p className="text-caption text-muted-foreground">{label}</p>
        <p className="text-h2 tabular-nums">
          {value > 0n ? sign : ""}
          {formatRupiah(value)}
        </p>
      </div>
    </div>
  );
}

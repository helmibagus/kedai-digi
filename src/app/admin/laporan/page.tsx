import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  depositsByDay,
  operationalMetrics,
  salesByDay,
  sumSales,
  ticketStats,
  topProducts,
  wibRange,
} from "@/server/admin/metrics";
import { daysIn, PERIOD_PRESETS, resolvePeriod } from "@/server/admin/periods";
import { requirePermission } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatRupiah } from "@/shared/format";
import { TICKET_CATEGORY_LABEL } from "@/shared/support/rules";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Laporan" };

const PRESET_LABEL: Record<(typeof PERIOD_PRESETS)[number], string> = {
  "7": "7 hari",
  "30": "30 hari",
  "bulan-ini": "Bulan ini",
  "bulan-lalu": "Bulan lalu",
};

export default function ReportsPage({ searchParams }: PageProps<"/admin/laporan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

async function Reports({ searchParams }: Pick<PageProps<"/admin/laporan">, "searchParams">) {
  await requirePermission("reports.finance.view");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const period = resolvePeriod({ periode: one(sp.periode), dari: one(sp.dari), sampai: one(sp.sampai) });
  const { from, to } = wibRange(period.fromDay, period.toDay);
  const [sales, deposits, top, tickets, ops] = await Promise.all([
    salesByDay(from, to),
    depositsByDay(from, to),
    topProducts(from, to),
    ticketStats(from, to),
    operationalMetrics(from, to),
  ]);
  const pct = (v: number | null) => (v === null ? "–" : `${v.toLocaleString("id-ID")}%`);
  const total = sumSales(sales);
  const depositTotal = deposits.reduce((s, d) => s + d.amount, 0n);
  const depositCount = deposits.reduce((s, d) => s + d.count, 0);
  const marginPct = total.net > 0n ? Number((total.profit * 1000n) / total.net) / 10 : 0;
  const days = daysIn(period);
  const csvHref = `/admin/laporan/csv?dari=${period.fromDay}&sampai=${period.toDay}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Laporan</h1>
          <p className="text-body text-muted-foreground">
            {period.label} ({period.fromDay} s.d. {period.toDay}, WIB). Pesanan dihitung menurut tanggal
            dibuat.
          </p>
        </div>
        <Button asChild variant="outline">
          <a href={csvHref}>
            <Download aria-hidden="true" /> Unduh CSV
          </a>
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <nav aria-label="Periode" className="flex flex-wrap gap-1">
          {PERIOD_PRESETS.map((p) => (
            <Link
              key={p}
              href={`/admin/laporan?periode=${p}`}
              aria-current={period.key === p ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center rounded-md border px-3 text-label",
                period.key === p ? "border-primary bg-secondary" : "border-border hover:bg-secondary/50",
              )}
            >
              {PRESET_LABEL[p]}
            </Link>
          ))}
        </nav>
        <form action="/admin/laporan" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-caption text-muted-foreground">
            Dari
            <Input type="date" name="dari" defaultValue={period.fromDay} className="w-40" />
          </label>
          <label className="flex flex-col gap-1 text-caption text-muted-foreground">
            Sampai
            <Input type="date" name="sampai" defaultValue={period.toDay} className="w-40" />
          </label>
          <Button type="submit" variant="outline">
            Terapkan
          </Button>
        </form>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Penjualan bersih"
          value={formatRupiah(total.net)}
          hint={`Kotor ${formatRupiah(total.gross)} − refund ${formatRupiah(total.refunded)}`}
        />
        <Stat
          label="Laba kotor"
          value={formatRupiah(total.profit)}
          hint={`Margin ${marginPct.toLocaleString("id-ID")}% · modal ${formatRupiah(total.cost)}`}
        />
        <Stat
          label="Pesanan"
          value={total.orders.toLocaleString("id-ID")}
          hint={total.orders ? `Rata-rata ${formatRupiah(total.net / BigInt(total.orders))}` : undefined}
        />
        <Stat label="Deposit masuk" value={formatRupiah(depositTotal)} hint={`${depositCount} transaksi`} />
      </dl>

      <section className="flex flex-col gap-2">
        <h2 className="text-h3">Operasional</h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Pembayaran berhasil"
            value={pct(ops.payments.successRate)}
            hint={`${ops.payments.paid} berhasil · ${ops.payments.failed} gagal/kedaluwarsa (${pct(ops.payments.failureRate)})`}
          />
          <Stat
            label="Biaya gateway"
            value={formatRupiah(ops.payments.fees)}
            hint={`${ops.payments.open} pembayaran masih terbuka`}
          />
          <Stat
            label="Konversi pelanggan baru"
            value={pct(ops.conversion.rate)}
            hint={`${ops.conversion.converted} dari ${ops.conversion.newCustomers} pendaftar sudah membeli`}
          />
          <Stat
            label="Galat API supplier"
            value={pct(ops.supplier.failureRate)}
            hint={`${ops.supplier.errors} dari ${ops.supplier.calls} panggilan`}
          />
          <Stat
            label="Saldo belum terpakai"
            value={formatRupiah(ops.unusedBalance)}
            hint="Kewajiban ke pelanggan saat ini, bukan pendapatan"
          />
        </dl>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-h3">Per hari</h2>
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-right text-caption tabular-nums">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Tanggal</th>
                <th className="px-3 py-2 font-medium">Pesanan</th>
                <th className="px-3 py-2 font-medium">Kotor</th>
                <th className="px-3 py-2 font-medium">Refund</th>
                <th className="px-3 py-2 font-medium">Bersih</th>
                <th className="px-3 py-2 font-medium">Modal</th>
                <th className="px-3 py-2 font-medium">Laba</th>
                <th className="px-3 py-2 font-medium">Deposit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...days].reverse().map((day) => {
                const r = sales.find((x) => x.day === day);
                const d = deposits.find((x) => x.day === day);
                return (
                  <tr key={day} className={r || d ? "" : "text-muted-foreground"}>
                    <td className="whitespace-nowrap px-3 py-1.5 text-left">{day}</td>
                    <td className="px-3 py-1.5">{r?.orders ?? 0}</td>
                    <td className="whitespace-nowrap px-3 py-1.5">{formatRupiah(r?.gross ?? 0n)}</td>
                    <td className="whitespace-nowrap px-3 py-1.5">{formatRupiah(r?.refunded ?? 0n)}</td>
                    <td className="whitespace-nowrap px-3 py-1.5">{formatRupiah(r?.net ?? 0n)}</td>
                    <td className="whitespace-nowrap px-3 py-1.5">{formatRupiah(r?.cost ?? 0n)}</td>
                    <td className="whitespace-nowrap px-3 py-1.5">{formatRupiah(r?.profit ?? 0n)}</td>
                    <td className="whitespace-nowrap px-3 py-1.5">{formatRupiah(d?.amount ?? 0n)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="flex flex-col gap-2">
          <h2 className="text-h3">Produk terlaris</h2>
          {top.length ? (
            <ol className="divide-y divide-border rounded-lg border border-border bg-card">
              {top.map((p, i) => (
                <li key={p.name} className="flex items-center justify-between gap-3 px-4 py-2 text-caption">
                  <span className="min-w-0 truncate">
                    {i + 1}. {presentName(p.name).title}
                  </span>
                  <span className="whitespace-nowrap tabular-nums">
                    {p.qty}× · {formatRupiah(p.revenue)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty />
          )}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-h3">Tiket support</h2>
          {tickets.length ? (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-caption">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Kategori</th>
                    <th className="px-3 py-2 text-right font-medium">Tiket</th>
                    <th className="px-3 py-2 text-right font-medium">Respon pertama</th>
                    <th className="px-3 py-2 text-right font-medium">Selesai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {tickets.map((t) => (
                    <tr key={t.category}>
                      <td className="px-3 py-1.5">
                        {TICKET_CATEGORY_LABEL[t.category as keyof typeof TICKET_CATEGORY_LABEL] ??
                          t.category}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{t.count}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{hours(t.avgFirstHours)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{hours(t.avgResolveHours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty />
          )}
          <p className="text-caption text-muted-foreground">Rata-rata waktu sejak tiket dibuat.</p>
        </section>
      </div>
    </div>
  );
}

function hours(h: number | null): string {
  if (h === null) return "—";
  if (h < 1) return `${Math.round(h * 60)} mnt`;
  return `${h.toLocaleString("id-ID", { maximumFractionDigits: 1 })} jam`;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="text-h3 tabular-nums">{value}</dd>
      {hint ? <dd className="text-caption text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

function Empty() {
  return (
    <p className="rounded-lg border border-dashed border-border bg-card px-4 py-6 text-center text-caption text-muted-foreground">
      Belum ada data.
    </p>
  );
}

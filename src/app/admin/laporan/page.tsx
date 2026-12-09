import { Download } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { AdminHeader, AdminTabs } from "@/components/admin/ui";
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
      <AdminHeader
        title="Laporan"
        description={`${period.label} (${period.fromDay} s.d. ${period.toDay}, WIB). Pesanan dihitung menurut tanggal dibuat.`}
        actions={
          <Button asChild variant="outline">
            <a href={csvHref}>
              <Download aria-hidden="true" /> Unduh CSV
            </a>
          </Button>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <AdminTabs
          label="Periode"
          items={PERIOD_PRESETS.map((p) => ({
            href: `/admin/laporan?periode=${p}`,
            label: PRESET_LABEL[p],
            active: period.key === p,
          }))}
        />
        <form
          action="/admin/laporan"
          className="flex flex-wrap items-end gap-2 rounded-xl border border-garis bg-card p-2"
        >
          <label className="flex flex-col gap-1 text-caption text-muted-foreground">
            Dari
            <Input type="date" name="dari" defaultValue={period.fromDay} className="h-9 w-40" />
          </label>
          <label className="flex flex-col gap-1 text-caption text-muted-foreground">
            Sampai
            <Input type="date" name="sampai" defaultValue={period.toDay} className="h-9 w-40" />
          </label>
          <Button type="submit" size="sm">
            Terapkan
          </Button>
        </form>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-garis bg-garis lg:grid-cols-4 [&>div:first-child]:col-span-2 [&>div:last-child]:col-span-2 lg:[&>div:first-child]:col-span-1 lg:[&>div:last-child]:col-span-1">
        <Stat
          strong
          label="Penjualan bersih"
          value={formatRupiah(total.net)}
          hint={`Kotor ${formatRupiah(total.gross)} − refund ${formatRupiah(total.refunded)}`}
        />
        <Stat
          label="Laba kotor"
          value={formatRupiah(total.profit)}
          hint={`Margin ${marginPct.toLocaleString("id-ID")}%, modal ${formatRupiah(total.cost)}`}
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
        <dl className="grid gap-px overflow-hidden rounded-xl border border-garis bg-garis grid-cols-2 lg:grid-cols-3 [&>div:last-child]:col-span-2">
          <Stat
            label="Pembayaran berhasil"
            value={pct(ops.payments.successRate)}
            hint={`${ops.payments.paid} berhasil, ${ops.payments.failed} gagal/kedaluwarsa (${pct(ops.payments.failureRate)})`}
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
        <div className="max-h-[28rem] overflow-auto rounded-xl border border-garis bg-card">
          <table className="kd-tabel tabular-nums [&_td:not(:first-child)]:text-right [&_th:not(:first-child)]:text-right">
            <thead>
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
            <tbody>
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
            <ol className="flex flex-col gap-2.5 rounded-xl border border-garis bg-card p-4">
              {top.map((p, i) => {
                const best = top[0]!.revenue;
                const w = best > 0n ? Number((p.revenue * 1000n) / best) / 10 : 0;
                return (
                  <li key={p.name} className="flex flex-col gap-1 text-caption">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate">
                        <span className="mr-1.5 font-bold text-muted-foreground tabular-nums">{i + 1}</span>
                        {presentName(p.name).title}
                      </span>
                      <span className="whitespace-nowrap tabular-nums">
                        <span className="text-muted-foreground">{p.qty}×</span>{" "}
                        <strong>{formatRupiah(p.revenue)}</strong>
                      </span>
                    </span>
                    <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-krem">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          i === 0 ? "bg-kunyit" : "bg-hijau-kedai/80",
                        )}
                        style={{ width: `${Math.max(w, 2)}%` }}
                      />
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <Empty />
          )}
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-h3">Tiket support</h2>
          {tickets.length ? (
            <div className="overflow-x-auto rounded-xl border border-garis bg-card">
              <table className="kd-tabel">
                <thead>
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Kategori</th>
                    <th className="px-3 py-2 text-right font-medium">Tiket</th>
                    <th className="px-3 py-2 text-right font-medium">Respon pertama</th>
                    <th className="px-3 py-2 text-right font-medium">Selesai</th>
                  </tr>
                </thead>
                <tbody>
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

function Stat({
  label,
  value,
  hint,
  strong,
}: {
  label: string;
  value: string;
  hint?: string;
  strong?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-0.5 px-5 py-4", strong ? "bg-hijau-kedai text-putih" : "bg-card")}>
      <dt className={cn("text-caption", strong ? "text-putih/75" : "text-muted-foreground")}>{label}</dt>
      <dd className="text-h3 leading-tight font-bold tabular-nums">{value}</dd>
      {hint ? (
        <dd className={cn("text-caption", strong ? "text-putih/75" : "text-muted-foreground")}>{hint}</dd>
      ) : null}
    </div>
  );
}

function Empty() {
  return (
    <p className="rounded-xl border-2 border-dashed border-garis bg-card/60 px-4 py-6 text-center text-caption text-muted-foreground">
      Belum ada data.
    </p>
  );
}

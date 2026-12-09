import {
  ArrowDownToLine,
  Check,
  ChevronRight,
  MessagesSquare,
  Minus,
  Package,
  PiggyBank,
  ReceiptText,
  Tags,
  TrendingUp,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { addDays, sumSales } from "@/server/admin/metrics";
import { getAdminOverview } from "@/server/admin/overview";
import {
  accessFor,
  can,
  PERMISSIONS,
  ROLE_LABELS,
  type Access,
  type Permission,
  type Role,
} from "@/server/auth/permissions";
import { formatRupiah } from "@/shared/format";
import { getPaymentAdapter } from "@/server/payment/registry";
import { cn } from "@/shared/utils";
import { requireStaff } from "@/server/auth/session";

export const metadata: Metadata = { title: "Admin" };

const PERMISSION_LABELS: Record<Permission, string> = {
  "orders.view": "Melihat pesanan",
  "customers.view": "Melihat pelanggan",
  "customers.manage": "Membekukan wallet / menangguhkan akun",
  "customers.reset2fa": "Reset 2FA pelanggan",
  "tickets.handle": "Menangani tiket support",
  "delivery.reveal": "Membuka data pengiriman pelanggan",
  "catalog.manage": "Mengelola produk, kategori, dan kurasi",
  "pricing.manage": "Mengatur harga dan margin",
  "refund.request": "Mengajukan refund manual",
  "refund.process": "Memproses refund manual",
  "wallet.adjust.request": "Mengajukan adjustment saldo",
  "wallet.adjust.approve": "Menyetujui adjustment saldo",
  "deposits.review": "Meninjau deposit bermasalah",
  "reports.finance.view": "Melihat laporan keuangan",
  "content.manage": "Mengelola konten (blog, FAQ, halaman)",
  "payments.configure": "Konfigurasi payment provider & feature flag",
  "admins.manage": "Mengelola akun admin dan role",
  "logs.view": "Melihat audit log, API log, dan job",
};

const ACCESS_LABELS: Record<Access, string> = {
  allow: "Ya",
  request: "Ajukan",
  approve: "Setujui",
  reason: "Dengan alasan",
};

export default function AdminHome() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminContent />
    </Suspense>
  );
}

async function AdminContent() {
  const user = await requireStaff();
  const role = user.role as Role;
  const finance = can(role, "reports.finance.view");
  const {
    today,
    sales,
    customers,
    newCustomers,
    liabilities,
    deposits30,
    waitingDeposits,
    failedOrders,
    attentionOrders,
    reviewDeposits,
    draftProducts,
    pendingPrices,
    openTickets,
    pendingAdjustments,
    pendingRefunds,
    balance,
    payment,
    maintenance,
  } = await getAdminOverview({ finance, supplierBalance: finance || can(role, "catalog.manage") });
  const total = sumSales(sales);
  const todaySales = sales.find((r) => r.day === today);
  const qrisLive = payment.qrisEnabled && getPaymentAdapter() !== null && !maintenance.enabled;

  const queues = [
    {
      show: can(role, "orders.view"),
      label: "Pesanan perlu dicek",
      count: attentionOrders,
      href: "/admin/pesanan?filter=attention",
      urgent: true,
      icon: ReceiptText,
      todo: "Status tidak pasti atau macet > 30 menit. Cek di HStockPlus, lalu hubungkan atau refund.",
    },
    {
      show: can(role, "tickets.handle"),
      label: "Tiket terbuka",
      count: openTickets,
      href: "/admin/tiket",
      urgent: false,
      icon: MessagesSquare,
      todo: "Balas paling lambat 24 jam; tiket soal dana didahulukan.",
    },
    {
      show: can(role, "deposits.review"),
      label: "Deposit perlu ditinjau",
      count: reviewDeposits,
      href: "/admin/deposits?filter=review",
      urgent: true,
      icon: ArrowDownToLine,
      todo: "Nominal beda atau terlambat. Cocokkan dengan mutasi QRIS, lalu kredit atau tolak.",
    },
    {
      show: can(role, "refund.process"),
      label: "Refund menunggu persetujuan",
      count: pendingRefunds,
      href: "/admin/pesanan?filter=refund",
      urgent: true,
      icon: Undo2,
      todo: "Diajukan tim support. Setujui atau tolak (bukan oleh pengaju).",
    },
    {
      show: can(role, "wallet.adjust.approve"),
      label: "Adjustment menunggu persetujuan",
      count: pendingAdjustments,
      href: "/admin/wallet",
      urgent: true,
      icon: Wallet,
      todo: "Koreksi saldo menunggu persetujuan SUPER_ADMIN.",
    },
    {
      show: can(role, "pricing.manage"),
      label: "Harga menunggu persetujuan",
      count: pendingPrices,
      href: "/admin/produk?status=harga",
      urgent: false,
      icon: Tags,
      todo: "Perubahan harga besar dari supplier. Pembelian produk ini ditahan sampai disetujui.",
    },
    {
      show: can(role, "catalog.manage"),
      label: "Produk menunggu kurasi",
      count: draftProducts,
      href: "/admin/produk",
      urgent: false,
      icon: Package,
      todo: "Produk baru dari sinkronisasi. Tinjau sebelum tampil di toko.",
    },
  ].filter((q) => q.show);

  const max = sales.reduce((m, r) => (r.net > m ? r.net : m), 0n);
  const active = queues.filter((q) => q.count > 0).sort((x, y) => Number(y.urgent) - Number(x.urgent));
  const idle = queues.filter((q) => q.count === 0);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Jakarta" }).format(
      new Date(),
    ),
  );
  const greeting =
    hour < 11 ? "Selamat pagi" : hour < 15 ? "Selamat siang" : hour < 19 ? "Selamat sore" : "Selamat malam";
  const days = Array.from({ length: 30 }, (_, i) => {
    const day = addDays(today, i - 29);
    const row = sales.find((r) => r.day === day);
    return { day, net: row?.net ?? 0n, orders: row?.orders ?? 0 };
  });

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-h1">
            {greeting}
            {user.name ? `, ${user.name.split(" ")[0]}` : ""}
          </h1>
          <Badge variant="outline">{ROLE_LABELS[user.role]}</Badge>
        </div>
        <ul className="flex flex-wrap gap-2 text-caption" aria-label="Status sistem">
          <StatusPill
            ok={qrisLive}
            label={qrisLive ? "Deposit QRIS aktif" : "Deposit QRIS nonaktif"}
            href="/admin/pembayaran"
          />
          <StatusPill
            ok={!maintenance.enabled}
            label={maintenance.enabled ? "Maintenance aktif" : "Toko buka"}
            href="/admin/pengaturan"
          />
          {balance !== null ? (
            <StatusPill ok label={`Saldo HStockPlus ${balance}`} href="/admin/produk" />
          ) : null}
        </ul>
      </header>

      <section aria-labelledby="tindakan" className="flex flex-col gap-3">
        <h2 id="tindakan" className="text-h3">
          Perlu tindakan sekarang
        </h2>
        {active.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {active.map((q) => (
              <li key={q.label}>
                <Link
                  href={q.href}
                  className={cn(
                    "group flex h-full items-start gap-4 rounded-lg border bg-card p-4 transition duration-150 hover:-translate-y-0.5 hover:shadow-angkat focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0",
                    q.urgent ? "border-kunyit/70" : "border-border",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-11 shrink-0 place-items-center rounded-md",
                      q.urgent ? "bg-kunyit-muda text-warning" : "bg-secondary text-primary",
                    )}
                  >
                    <q.icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-label">{q.label}</span>
                      <span className="text-h2 tabular-nums">{q.count > 999 ? "999+" : q.count}</span>
                    </span>
                    <span className="text-caption text-muted-foreground">{q.todo}</span>
                    <span className="mt-1 inline-flex items-center gap-1 text-caption font-semibold text-primary">
                      Buka{" "}
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 transition-transform group-hover:translate-x-0.5"
                      />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-body">
            <span className="grid size-10 place-items-center rounded-full bg-secondary text-primary">
              <Check aria-hidden="true" className="size-5" />
            </span>
            Semua beres. Tidak ada antrean yang perlu ditindaklanjuti.
          </p>
        )}
        {idle.length ? (
          <p className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
            Kosong:
            {idle.map((q) => (
              <Link
                key={q.label}
                href={q.href}
                className="rounded-full border border-border bg-card px-2.5 py-1 hover:text-foreground"
              >
                {q.label}
              </Link>
            ))}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="angka" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="angka" className="text-h3">
            30 hari terakhir
          </h2>
          {finance ? (
            <Link href="/admin/laporan" className="text-caption font-semibold text-primary hover:underline">
              Laporan lengkap
            </Link>
          ) : null}
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {finance ? (
            <>
              <Stat
                icon={TrendingUp}
                label="Penjualan bersih"
                value={formatRupiah(total.net)}
                hint={`Hari ini ${formatRupiah(todaySales?.net ?? 0n)}`}
              />
              <Stat
                icon={PiggyBank}
                label="Laba kotor"
                value={formatRupiah(total.profit)}
                hint={`Modal ${formatRupiah(total.cost)} · refund ${formatRupiah(total.refunded)}`}
              />
              <Stat
                icon={ReceiptText}
                label="Pesanan"
                value={String(total.orders)}
                hint={`${failedOrders} gagal (sudah direfund)`}
              />
              <Stat
                icon={ArrowDownToLine}
                label="Deposit masuk"
                value={formatRupiah(deposits30?.amount ?? 0n)}
                hint={`${deposits30?.count ?? 0} transaksi · ${waitingDeposits} menunggu bayar`}
              />
              <Stat
                icon={Wallet}
                label="Saldo pelanggan"
                value={formatRupiah(liabilities ?? 0n)}
                hint="Kewajiban: saldo yang belum dibelanjakan"
              />
            </>
          ) : (
            <Stat
              icon={ReceiptText}
              label="Pesanan gagal"
              value={String(failedOrders)}
              hint="30 hari terakhir"
            />
          )}
          <Stat icon={Users} label="Pelanggan" value={String(customers)} hint={`${newCustomers} baru`} />
        </dl>
      </section>

      {finance ? (
        <section
          aria-labelledby="grafik"
          className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="grafik" className="text-h3">
              Penjualan bersih per hari
            </h2>
            <p className="text-caption text-muted-foreground">
              Tertinggi {formatRupiah(max)} ·{" "}
              <span className="inline-block size-2 rounded-sm bg-kunyit" aria-hidden="true" /> hari ini
            </p>
          </div>
          {max === 0n ? (
            <p className="rounded-md bg-krem px-4 py-8 text-center text-body text-muted-foreground">
              Belum ada penjualan dalam 30 hari terakhir. Grafik muncul setelah pesanan pertama.
            </p>
          ) : (
            <ol className="flex h-44 items-end gap-1 border-b border-border" aria-hidden="true">
              {days.map((d) => {
                const pct = max > 0n ? Number((d.net * 1000n) / max) / 10 : 0;
                return (
                  <li key={d.day} className="group relative flex h-full flex-1 items-end">
                    <span
                      className={cn(
                        "block w-full rounded-t-sm transition-colors",
                        d.day === today ? "bg-kunyit" : "bg-primary/80 group-hover:bg-primary",
                      )}
                      style={{ height: `${Math.max(pct, d.net > 0n ? 3 : 1)}%` }}
                    />
                    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-tinta px-2 py-1 text-caption text-putih group-hover:block">
                      {d.day.slice(5)}: {formatRupiah(d.net)} · {d.orders} pesanan
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="flex justify-between text-caption text-muted-foreground">
            <span>{addDays(today, -29)}</span>
            <span>{today} (WIB)</span>
          </div>
          <details>
            <summary className="cursor-pointer text-caption text-muted-foreground">
              Lihat angka per hari
            </summary>
            <div className="mt-2 max-h-64 overflow-auto">
              <table className="w-full text-caption tabular-nums">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-1 font-medium">Tanggal</th>
                    <th className="py-1 text-right font-medium">Pesanan</th>
                    <th className="py-1 text-right font-medium">Penjualan bersih</th>
                  </tr>
                </thead>
                <tbody>
                  {[...days].reverse().map((d) => (
                    <tr key={d.day} className="border-t border-border">
                      <td className="py-1">{d.day}</td>
                      <td className="py-1 text-right">{d.orders}</td>
                      <td className="py-1 text-right">{formatRupiah(d.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      ) : null}

      <details className="rounded-lg">
        <summary className="cursor-pointer text-label text-muted-foreground">Hak akses kamu</summary>
        <div className="mt-3">
          <PermissionCard user={{ role }} />
        </div>
      </details>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
      <dt className="flex items-center gap-2 text-caption text-muted-foreground">
        <Icon aria-hidden="true" className="size-4 text-primary" /> {label}
      </dt>
      <dd className="text-h3 tabular-nums">{value}</dd>
      {hint ? <dd className="text-caption text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

function StatusPill({ ok, label, href }: { ok: boolean; label: string; href: string }) {
  return (
    <li>
      <Link
        href={href}
        className={cn(
          "inline-flex min-h-8 items-center gap-2 rounded-full border px-3 hover:bg-card",
          ok ? "border-border text-foreground" : "border-kunyit/70 bg-kunyit-muda text-warning",
        )}
      >
        <span className={cn("size-2 rounded-full", ok ? "bg-success" : "bg-kunyit")} aria-hidden="true" />
        {label}
      </Link>
    </li>
  );
}

function PermissionCard({ user }: { user: { role: Role } }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Hak akses kamu</CardTitle>
        <CardDescription>
          Sesuai permission matrix. Aksi berlabel “Ajukan” membutuhkan persetujuan role lain, dan pengaju
          tidak bisa menyetujui pengajuannya sendiri.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y divide-border">
          {PERMISSIONS.map((p) => {
            const access = accessFor(user.role, p);
            return (
              <li key={p} className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-body">{PERMISSION_LABELS[p]}</span>
                {access ? (
                  <span className="inline-flex items-center gap-1 text-label text-success">
                    <Check aria-hidden="true" className="size-4" /> {ACCESS_LABELS[access]}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-label font-normal text-muted-foreground">
                    <Minus aria-hidden="true" className="size-4" /> Tidak
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

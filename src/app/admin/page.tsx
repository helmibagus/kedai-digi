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
import { AdminHeader } from "@/components/admin/ui";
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

  const todayLabel = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Jakarta",
  }).format(new Date());

  return (
    <div className="flex flex-col gap-9">
      <AdminHeader
        title={`${greeting}${user.name ? `, ${user.name.split(" ")[0]}` : ""}`}
        description={`${todayLabel}. Masuk sebagai ${ROLE_LABELS[user.role]}.`}
        meta={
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
        }
      />

      <section aria-labelledby="tindakan" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="tindakan" className="text-h3">
            Perlu tindakan sekarang
          </h2>
          {active.length ? (
            <p className="text-caption text-muted-foreground">
              {active.reduce((n, q) => n + q.count, 0)} item di {active.length} antrean
            </p>
          ) : null}
        </div>
        {active.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {active.map((q) => (
              <li key={q.label} className="kd-tiket-bayang">
                <Link
                  href={q.href}
                  className="kd-tiket group flex h-full bg-card focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span
                    className={cn(
                      "flex w-[4.5rem] shrink-0 flex-col items-center justify-center gap-1 border-r-2 border-dashed border-garis",
                      q.urgent ? "bg-kunyit text-tinta" : "bg-hijau-muda text-hijau-kedai",
                    )}
                  >
                    <q.icon aria-hidden="true" className="size-4 opacity-70" />
                    <span className="text-h2 leading-none font-bold tabular-nums">
                      {q.count > 999 ? "999+" : q.count}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1 px-4 py-3.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-label font-semibold">{q.label}</span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-hijau-kedai transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                      />
                    </span>
                    <span className="text-caption text-muted-foreground">{q.todo}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-3 rounded-xl border border-garis bg-card p-4 text-body">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-hijau-kedai text-kunyit">
              <Check aria-hidden="true" className="size-5" strokeWidth={3} />
            </span>
            Semua beres. Tidak ada antrean yang perlu ditindaklanjuti.
          </p>
        )}
        {idle.length ? (
          <ul
            className="flex flex-wrap gap-x-4 gap-y-1.5 text-caption text-muted-foreground"
            aria-label="Antrean kosong"
          >
            {idle.map((q) => (
              <li key={q.label}>
                <Link href={q.href} className="inline-flex items-center gap-1.5 hover:text-foreground">
                  <Check aria-hidden="true" className="size-3.5 text-hijau-daun" strokeWidth={3} />
                  {q.label}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section aria-labelledby="angka" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="angka" className="text-h3">
            30 hari terakhir
          </h2>
          {finance ? (
            <Link
              href="/admin/laporan"
              className="text-caption font-semibold text-hijau-kedai hover:underline"
            >
              Buka laporan lengkap
            </Link>
          ) : null}
        </div>
        <div className="grid overflow-hidden rounded-xl border border-garis bg-card lg:grid-cols-[1fr_20rem]">
          {finance ? (
            <div className="flex min-w-0 flex-col gap-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-label text-muted-foreground">
                    <TrendingUp aria-hidden="true" className="size-4 text-hijau-kedai" /> Penjualan bersih
                  </p>
                  <p className="text-display leading-none font-bold tracking-tight tabular-nums">
                    {formatRupiah(total.net)}
                  </p>
                </div>
                <p className="rounded-lg bg-kunyit-muda px-3 py-1.5 text-caption text-tinta">
                  Hari ini <strong className="tabular-nums">{formatRupiah(todaySales?.net ?? 0n)}</strong>
                </p>
              </div>
              {max === 0n ? (
                <p className="rounded-lg bg-krem px-4 py-10 text-center text-body text-muted-foreground">
                  Belum ada penjualan dalam 30 hari terakhir. Grafik muncul setelah pesanan pertama.
                </p>
              ) : (
                <ol
                  className="flex min-h-40 flex-1 items-end gap-[3px] border-b border-garis bg-[repeating-linear-gradient(to_top,var(--kd-garis)_0_1px,transparent_1px_25%)]"
                  aria-hidden="true"
                >
                  {days.map((d) => {
                    const pct = max > 0n ? Number((d.net * 1000n) / max) / 10 : 0;
                    return (
                      <li key={d.day} className="group relative flex h-full flex-1 items-end">
                        <span
                          className={cn(
                            "block w-full rounded-t-[3px] transition-colors",
                            d.day === today
                              ? "bg-kunyit"
                              : d.net > 0n
                                ? "bg-hijau-kedai/85 group-hover:bg-hijau-kedai"
                                : "bg-garis",
                          )}
                          style={{ height: `${Math.max(pct, d.net > 0n ? 3 : 1.5)}%` }}
                        />
                        <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-tinta px-2 py-1 text-caption text-putih group-hover:block">
                          {d.day.slice(5)}: {formatRupiah(d.net)}, {d.orders} pesanan
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
              <div className="-mt-3 flex justify-between text-caption text-muted-foreground">
                <span>{addDays(today, -29)}</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block size-2 rounded-sm bg-kunyit" aria-hidden="true" /> {today}{" "}
                  (WIB)
                </span>
              </div>
              <details className="kd-accordion">
                <summary className="cursor-pointer text-caption font-medium text-hijau-kedai">
                  Lihat angka per hari (tertinggi {formatRupiah(max)})
                </summary>
                <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-garis">
                  <table className="kd-tabel tabular-nums">
                    <thead>
                      <tr>
                        <th>Tanggal</th>
                        <th className="text-right">Pesanan</th>
                        <th className="text-right">Penjualan bersih</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...days].reverse().map((d) => (
                        <tr key={d.day}>
                          <td>{d.day}</td>
                          <td className="text-right">{d.orders}</td>
                          <td className="text-right">{formatRupiah(d.net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          ) : null}
          <dl
            className={cn(
              "grid grid-cols-2 gap-px bg-garis lg:grid-cols-1 [&>div:last-child]:col-span-2 lg:[&>div:last-child]:col-span-1",
              finance ? "border-t border-garis lg:border-t-0 lg:border-l" : "lg:col-span-2",
            )}
          >
            {finance ? (
              <>
                <Ledger
                  icon={PiggyBank}
                  label="Laba kotor"
                  value={formatRupiah(total.profit)}
                  hint={`Modal ${formatRupiah(total.cost)}, refund ${formatRupiah(total.refunded)}`}
                />
                <Ledger
                  icon={ReceiptText}
                  label="Pesanan"
                  value={String(total.orders)}
                  hint={`${failedOrders} gagal (sudah direfund)`}
                />
                <Ledger
                  icon={ArrowDownToLine}
                  label="Deposit masuk"
                  value={formatRupiah(deposits30?.amount ?? 0n)}
                  hint={`${deposits30?.count ?? 0} transaksi, ${waitingDeposits} menunggu bayar`}
                />
                <Ledger
                  icon={Wallet}
                  label="Saldo pelanggan"
                  value={formatRupiah(liabilities ?? 0n)}
                  hint="Kewajiban: saldo yang belum dibelanjakan"
                />
              </>
            ) : (
              <Ledger
                icon={ReceiptText}
                label="Pesanan gagal"
                value={String(failedOrders)}
                hint="30 hari terakhir"
              />
            )}
            <Ledger icon={Users} label="Pelanggan" value={String(customers)} hint={`${newCustomers} baru`} />
          </dl>
        </div>
      </section>

      <details className="kd-accordion group rounded-xl border border-garis bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-label font-semibold [&::-webkit-details-marker]:hidden">
          Hak akses kamu
          <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
        </summary>
        <div className="border-t border-garis px-5 pb-2">
          <PermissionCard user={{ role }} />
        </div>
      </details>
    </div>
  );
}

function Ledger({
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
    <div className="flex flex-1 flex-col justify-center gap-0.5 bg-card px-4 py-3.5 sm:px-5">
      <dt className="flex items-center gap-2 text-caption text-muted-foreground">
        <Icon aria-hidden="true" className="size-3.5 text-hijau-kedai" /> {label}
      </dt>
      <dd className="text-h3 leading-tight font-bold tabular-nums">{value}</dd>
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
          "inline-flex min-h-8 items-center gap-2 rounded-full border px-3 font-medium transition-colors",
          ok
            ? "border-garis bg-card text-foreground hover:border-hijau-kedai"
            : "border-kunyit bg-kunyit-muda text-warning",
        )}
      >
        <span className="relative flex size-2" aria-hidden="true">
          {ok ? <span className="kd-ping absolute inset-0 rounded-full bg-hijau-daun/60" /> : null}
          <span className={cn("relative size-2 rounded-full", ok ? "bg-hijau-daun" : "bg-kunyit")} />
        </span>
        {label}
      </Link>
    </li>
  );
}

function PermissionCard({ user }: { user: { role: Role } }) {
  return (
    <div className="flex flex-col gap-2 pt-4">
      <p className="text-caption text-muted-foreground">
        Sesuai permission matrix. Aksi berlabel “Ajukan” membutuhkan persetujuan role lain, dan pengaju tidak
        bisa menyetujui pengajuannya sendiri.
      </p>
      <ul className="grid divide-y divide-garis sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0">
        {PERMISSIONS.map((p) => {
          const access = accessFor(user.role, p);
          return (
            <li key={p} className="flex items-center justify-between gap-4 border-garis py-2.5 sm:border-b">
              <span className="text-caption">{PERMISSION_LABELS[p]}</span>
              {access ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-caption font-semibold text-success">
                  <Check aria-hidden="true" className="size-3.5" /> {ACCESS_LABELS[access]}
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 text-caption text-muted-foreground">
                  <Minus aria-hidden="true" className="size-3.5" /> Tidak
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

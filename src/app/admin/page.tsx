import { Check, ChevronRight, Minus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { addDays, salesByDay, sumSales, todayWib, wibRange } from "@/lib/admin/metrics";
import {
  accessFor,
  can,
  PERMISSIONS,
  ROLE_LABELS,
  type Access,
  type Permission,
  type Role,
} from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { getMaintenance } from "@/lib/ops/settings";
import { getPaymentAdapter } from "@/lib/payment/registry";
import { getSupplierAdapter } from "@/lib/supplier/registry";
import { cn } from "@/lib/utils";
import { getPaymentConfig } from "@/lib/wallet/config";
import { requireStaff } from "@/lib/auth/session";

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

function minutesAgo(n: number): Date {
  return new Date(Date.now() - n * 60_000);
}

async function supplierBalance(): Promise<string> {
  const adapter = getSupplierAdapter();
  if (!adapter) return "Belum terhubung";
  try {
    const b = await adapter.getBalance();
    return `${b.amount} ${b.currency}`;
  } catch {
    return "Tidak bisa dicek";
  }
}

async function AdminContent() {
  const user = await requireStaff();
  const role = user.role as Role;
  const finance = can(role, "reports.finance.view");
  const today = todayWib();
  const last30 = wibRange(addDays(today, -29), today);
  const thirtyAgo = last30.from;

  const [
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
  ] = await Promise.all([
    finance ? salesByDay(last30.from, last30.to) : Promise.resolve([]),
    db.user.count({ where: { role: "CUSTOMER", status: { not: "DELETED" } } }),
    db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: thirtyAgo } } }),
    finance ? db.wallet.aggregate({ _sum: { balance: true } }) : Promise.resolve(null),
    finance
      ? db.deposit.aggregate({
          where: { status: "PAID", paidAt: { gte: thirtyAgo } },
          _sum: { amount: true },
          _count: true,
        })
      : Promise.resolve(null),
    db.deposit.count({ where: { status: "WAITING_PAYMENT" } }),
    db.order.count({ where: { status: "FAILED", createdAt: { gte: thirtyAgo } } }),
    db.order.count({
      where: {
        OR: [{ status: "UNKNOWN" }, { status: "PROCESSING", createdAt: { lt: minutesAgo(30) } }],
      },
    }),
    db.deposit.count({ where: { reviewFlag: true } }),
    db.product.count({ where: { status: "DRAFT" } }),
    db.product.count({ where: { pendingSellingPrice: { not: null } } }),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
    db.walletAdjustment.count({ where: { status: "PENDING" } }),
    db.refund.count({ where: { status: "PENDING_APPROVAL" } }),
    finance || can(role, "catalog.manage") ? supplierBalance() : Promise.resolve(null),
    getPaymentConfig(),
    getMaintenance(),
  ]);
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
    },
    { show: can(role, "tickets.handle"), label: "Tiket terbuka", count: openTickets, href: "/admin/tiket" },
    {
      show: can(role, "deposits.review"),
      label: "Deposit perlu ditinjau",
      count: reviewDeposits,
      href: "/admin/deposits?filter=review",
      urgent: true,
    },
    {
      show: can(role, "refund.process"),
      label: "Refund menunggu persetujuan",
      count: pendingRefunds,
      href: "/admin/pesanan?filter=refund",
      urgent: true,
    },
    {
      show: can(role, "wallet.adjust.approve"),
      label: "Adjustment menunggu persetujuan",
      count: pendingAdjustments,
      href: "/admin/wallet",
    },
    {
      show: can(role, "pricing.manage"),
      label: "Harga menunggu persetujuan",
      count: pendingPrices,
      href: "/admin/produk?status=harga",
    },
    {
      show: can(role, "catalog.manage"),
      label: "Produk menunggu kurasi",
      count: draftProducts,
      href: "/admin/produk",
    },
  ].filter((q) => q.show);

  const max = sales.reduce((m, r) => (r.net > m ? r.net : m), 0n);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-h1">Ringkasan</h1>
        <Badge variant="outline">{ROLE_LABELS[user.role]}</Badge>
      </div>
      {maintenance.enabled ? (
        <p className="rounded-md bg-warning-surface px-4 py-3 text-label text-warning">
          Maintenance mode aktif: deposit dan pembelian ditutup.{" "}
          <Link href="/admin/pengaturan" className="underline">
            Pengaturan
          </Link>
        </p>
      ) : null}

      <section aria-labelledby="antrian" className="flex flex-col gap-3">
        <h2 id="antrian" className="text-h3">
          Antrian kerja
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {queues.map((q) => (
            <li key={q.label}>
              <Link
                href={q.href}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 hover:bg-secondary/50",
                  q.urgent && q.count > 0 ? "border-warning/60" : "border-border",
                )}
              >
                <span className="text-body">{q.label}</span>
                <span className="flex items-center gap-1">
                  <span
                    className={cn(
                      "text-h3 tabular-nums",
                      q.count === 0 ? "text-muted-foreground" : q.urgent ? "text-warning" : "text-foreground",
                    )}
                  >
                    {q.count}
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="angka" className="flex flex-col gap-3">
        <h2 id="angka" className="text-h3">
          30 hari terakhir
        </h2>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {finance ? (
            <>
              <Stat
                label="Penjualan bersih"
                value={formatRupiah(total.net)}
                hint={`Hari ini ${formatRupiah(todaySales?.net ?? 0n)}`}
              />
              <Stat
                label="Laba kotor"
                value={formatRupiah(total.profit)}
                hint={`Modal ${formatRupiah(total.cost)} · refund ${formatRupiah(total.refunded)}`}
              />
              <Stat
                label="Pesanan"
                value={String(total.orders)}
                hint={`${failedOrders} gagal (sudah direfund)`}
              />
              <Stat
                label="Deposit masuk"
                value={formatRupiah(deposits30?._sum.amount ?? 0n)}
                hint={`${deposits30?._count ?? 0} transaksi · ${waitingDeposits} menunggu bayar`}
              />
              <Stat
                label="Saldo pelanggan (kewajiban)"
                value={formatRupiah(liabilities?._sum.balance ?? 0n)}
                hint="Total saldo yang belum dibelanjakan"
              />
            </>
          ) : (
            <Stat label="Pesanan gagal" value={String(failedOrders)} hint="30 hari terakhir" />
          )}
          <Stat label="Pelanggan" value={String(customers)} hint={`${newCustomers} baru`} />
          {balance !== null ? (
            <Stat label="Saldo HStockPlus" value={balance} hint="Diambil langsung dari supplier" />
          ) : null}
          <Stat
            label="Pembayaran QRIS"
            value={qrisLive ? "Aktif" : "Nonaktif"}
            hint={
              maintenance.enabled
                ? "Maintenance mode"
                : (getPaymentAdapter()?.name ?? "Gateway belum terpasang")
            }
          />
        </dl>
      </section>

      {finance && sales.length ? (
        <section
          aria-labelledby="grafik"
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="grafik" className="text-h3">
              Penjualan bersih per hari
            </h2>
            <Link href="/admin/laporan" className="text-caption underline">
              Laporan lengkap
            </Link>
          </div>
          <ol className="flex h-40 items-end gap-1" aria-label="Grafik penjualan bersih 30 hari">
            {Array.from({ length: 30 }, (_, i) => {
              const day = addDays(today, i - 29);
              const row = sales.find((r) => r.day === day);
              const pct = row && max > 0n ? Number((row.net * 1000n) / max) / 10 : 0;
              return (
                <li
                  key={day}
                  className="flex h-full flex-1 items-end"
                  title={`${day}: ${formatRupiah(row?.net ?? 0n)}`}
                >
                  <span
                    className="block w-full rounded-t-sm bg-primary"
                    style={{ height: `${Math.max(pct, row ? 2 : 0)}%` }}
                  />
                </li>
              );
            })}
          </ol>
          <p className="text-caption text-muted-foreground">
            {addDays(today, -29)} sampai {today} (WIB)
          </p>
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

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="text-h3 tabular-nums">{value}</dd>
      {hint ? <dd className="text-caption text-muted-foreground">{hint}</dd> : null}
    </div>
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

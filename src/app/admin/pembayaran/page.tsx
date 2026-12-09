import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { Pagination } from "@/components/catalog/pagination";
import { Pill } from "@/components/admin/pill";
import { AdminEmpty, AdminHeader, AdminTabs } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaymentStatus } from "@/generated/prisma/client";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import {
  listAdminPayments,
  PAYMENT_FILTERS,
  PAYMENT_PAGE_SIZE,
  type PaymentFilter,
} from "@/server/payment/queries";
import { env } from "@/server/env";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { getPaymentAdapter } from "@/server/payment/registry";
import { cn } from "@/shared/utils";
import { getPaymentConfig } from "@/server/wallet/config";
import { savePaymentSettingsAction } from "./actions";

export const metadata: Metadata = { title: "Pembayaran" };

const STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Dibuat",
  WAITING_PAYMENT: "Menunggu",
  PAID: "Dibayar",
  EXPIRED: "Kedaluwarsa",
  FAILED: "Gagal",
  REFUNDED: "Dikembalikan",
};
const PAY_TONE: Record<PaymentStatus, "ok" | "wait" | "bad" | "muted"> = {
  PENDING: "wait",
  WAITING_PAYMENT: "wait",
  PAID: "ok",
  EXPIRED: "muted",
  FAILED: "bad",
  REFUNDED: "bad",
};
const FILTERS = PAYMENT_FILTERS;
type Filter = PaymentFilter;
const FILTER_LABEL: Record<Filter, string> = {
  ALL: "Semua",
  review: "Perlu ditinjau",
  PAID: "Dibayar",
  WAITING_PAYMENT: "Menunggu",
  EXPIRED: "Kedaluwarsa",
  FAILED: "Gagal",
};

const MESSAGES: Record<string, { tone: "success" | "warning"; text: string }> = {
  disimpan: { tone: "success", text: "Pengaturan pembayaran disimpan." },
  "tidak-valid": { tone: "warning", text: "Pengaturan tidak valid." },
  "reauth-gagal": { tone: "warning", text: "Password atau kode 2FA salah. Pengaturan tidak disimpan." },
  "reauth-limit": { tone: "warning", text: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
};

export default function AdminPaymentsPage({ searchParams }: PageProps<"/admin/pembayaran">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Payments searchParams={searchParams} />
    </Suspense>
  );
}

async function Payments({ searchParams }: Pick<PageProps<"/admin/pembayaran">, "searchParams">) {
  const user = await requirePermission("deposits.review");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const raw = one(sp.filter);
  const filter: Filter = (FILTERS as readonly string[]).includes(raw ?? "") ? (raw as Filter) : "ALL";
  const page = Math.max(1, Math.min(Number(one(sp.hal)) || 1, 500));
  const pesan = one(sp.pesan);
  const detail = one(sp.detail)?.slice(0, 160);

  const size = PAYMENT_PAGE_SIZE;
  const [config, { items, total, lastWebhook, paid30 }] = await Promise.all([
    getPaymentConfig(),
    listAdminPayments(filter, page),
  ]);
  const adapter = getPaymentAdapter();
  const webhookUrl = `${env().APP_URL}/api/webhooks/payment/qrisgate`;
  const canConfigure = can(user.role, "payments.configure");
  const live = config.qrisEnabled && adapter !== null;

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Pembayaran"
        description="Gateway QRIS, batas deposit, dan seluruh transaksi pembayaran."
      />
      {pesan && MESSAGES[pesan] ? (
        <Alert variant={MESSAGES[pesan].tone}>
          {MESSAGES[pesan].text}
          {detail ? ` ${detail}` : ""}
        </Alert>
      ) : null}

      <section className="grid overflow-hidden rounded-xl border border-garis bg-card sm:grid-cols-3 sm:divide-x sm:divide-garis max-sm:divide-y max-sm:divide-garis">
        <Stat label="Deposit QRIS" value={live ? "Aktif" : "Nonaktif"} tone={live ? "ok" : "muted"} />
        <Stat
          label="Gateway"
          value={adapter ? adapter.name : "Belum terpasang"}
          tone={adapter ? "ok" : "muted"}
        />
        <Stat
          label="30 hari terakhir"
          value={formatRupiah(paid30.gross)}
          hint={`${paid30.count} pembayaran via webhook, biaya gateway ${formatRupiah(paid30.fee)}`}
        />
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-xl border border-garis bg-card p-5">
          <h2 className="text-h3">Koneksi QRISGate</h2>
          {adapter?.code === "qrisgate" ? (
            <Alert variant="success">QRISGATE_API_KEY dan QRISGATE_WEBHOOK_SECRET terpasang.</Alert>
          ) : adapter?.code === "mock" ? (
            <Alert variant="info">Development: memakai gateway tiruan. Pembayaran bisa disimulasikan.</Alert>
          ) : (
            <Alert variant="warning">
              Belum terhubung. Tambahkan QRISGATE_API_KEY dan QRISGATE_WEBHOOK_SECRET (Sensitive) di Vercel,
              lalu redeploy.
            </Alert>
          )}
          <dl className="grid gap-x-4 gap-y-2.5 text-caption sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted-foreground">Webhook URL</dt>
            <dd>
              <code className="block rounded-md bg-krem px-2 py-1 font-mono text-caption break-all ring-1 ring-garis">
                {webhookUrl}
              </code>
              <p className="text-caption text-muted-foreground">
                Tempel di pengaturan webhook dashboard QRISGate.
              </p>
            </dd>
            <dt className="text-muted-foreground">Webhook terakhir</dt>
            <dd>
              {lastWebhook
                ? `${formatDateTimeWib(lastWebhook.createdAt)} (${lastWebhook.provider})`
                : "Belum ada"}
            </dd>
            <dt className="text-muted-foreground">Cek status otomatis</dt>
            <dd>
              {adapter && !adapter.supportsStatusCheck
                ? "Tidak tersedia di gateway ini. Pembayaran yang tidak ter-webhook dicocokkan manual di halaman Deposit."
                : adapter
                  ? "Tersedia"
                  : "—"}
            </dd>
          </dl>
          <p className="text-caption text-muted-foreground">
            QRISGate mendeteksi pembayaran dari notifikasi aplikasi merchant di HP Android. Pastikan HP itu
            tetap menyala, online, dan aplikasi pendengarnya berjalan.
          </p>
        </section>

        {canConfigure ? (
          <form
            action={savePaymentSettingsAction}
            className="flex flex-col gap-4 rounded-xl border border-garis bg-card p-5"
          >
            <h2 className="text-h3">Pengaturan deposit</h2>
            <label className="flex items-center gap-3 rounded-lg bg-krem px-3 py-2.5 text-label font-medium">
              <input
                type="checkbox"
                name="qrisEnabled"
                defaultChecked={config.qrisEnabled}
                className="size-5 accent-primary"
              />
              Aktifkan deposit QRIS untuk pelanggan
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field name="minDeposit" label="Minimum deposit (Rp)" value={config.minDeposit.toString()} />
              <Field
                name="maxDeposit"
                label="Maksimum per transaksi (Rp)"
                value={config.maxDeposit.toString()}
              />
              <Field
                name="dailyMaxPerUser"
                label="Batas per pelanggan per hari (Rp)"
                value={config.dailyMaxPerUser.toString()}
              />
              <Field
                name="maxOpenPerUser"
                label="Deposit menunggu bayar per pelanggan"
                value={String(config.maxOpenPerUser)}
              />
              <Field
                name="expirationMinutes"
                label="Masa berlaku QR (menit, gateway tiruan)"
                value={String(config.expirationMinutes)}
              />
              <Field
                name="feePerTransaction"
                label="Biaya gateway per transaksi (Rp)"
                value={config.feePerTransaction.toString()}
              />
            </div>
            <p className="text-caption text-muted-foreground">
              Batas harian menghitung deposit yang dibayar dan yang sedang menunggu. Masa berlaku QR untuk
              QRISGate ditentukan oleh QRISGate.
            </p>
            <ReauthFields id="payment-settings" />
            <Button type="submit" className="w-fit">
              Simpan pengaturan
            </Button>
          </form>
        ) : null}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-h3">Transaksi</h2>
        <AdminTabs
          label="Filter pembayaran"
          items={FILTERS.map((f) => ({
            href: `/admin/pembayaran?filter=${f}`,
            label: FILTER_LABEL[f],
            active: filter === f,
          }))}
        />
        {items.length === 0 ? (
          <AdminEmpty title="Belum ada transaksi di filter ini." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-garis bg-card">
            <table className="kd-tabel">
              <thead>
                <tr>
                  <th className="px-3 py-2 font-medium">Kode</th>
                  <th className="px-3 py-2 font-medium">Pelanggan</th>
                  <th className="px-3 py-2 text-right font-medium">Nominal</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Dibuat</th>
                  <th className="px-3 py-2 font-medium">Dibayar</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2">
                      <Link href={`/admin/deposits?q=${p.reference}`} className="font-mono">
                        {p.reference}
                      </Link>
                      <div className="text-caption text-muted-foreground">{p.provider}</div>
                    </td>
                    <td className="px-3 py-2">{p.user.email}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatRupiah(p.amount)}
                      {p.fee > 0n ? (
                        <div className="text-caption text-muted-foreground">biaya {formatRupiah(p.fee)}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap gap-1">
                        <Pill tone={PAY_TONE[p.status]}>{STATUS_LABEL[p.status]}</Pill>
                        {p.reviewFlag ? <Pill tone="wait">Perlu ditinjau</Pill> : null}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDateTimeWib(p.createdAt)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {p.paidAt ? formatDateTimeWib(p.paidAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          pageCount={Math.max(1, Math.ceil(total / size))}
          hrefFor={(n) => `/admin/pembayaran?filter=${filter}&hal=${n}`}
        />
      </section>
    </div>
  );
}

function Field({ name, label, value }: { name: string; label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-caption text-muted-foreground">
        {label}
      </label>
      <Input id={name} name={name} defaultValue={value} inputMode="numeric" required maxLength={12} />
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "ok" | "muted";
}) {
  return (
    <div className="flex flex-col gap-0.5 px-5 py-4">
      <span className="text-caption text-muted-foreground">{label}</span>
      <span
        className={cn(
          "flex items-center gap-2 text-h3 leading-tight font-bold tabular-nums",
          tone === "muted" && "text-muted-foreground",
        )}
      >
        {tone ? (
          <span
            aria-hidden="true"
            className={cn("size-2.5 rounded-full", tone === "ok" ? "bg-hijau-daun" : "bg-tinta-redup/40")}
          />
        ) : null}
        {value}
      </span>
      {hint ? <span className="text-caption text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

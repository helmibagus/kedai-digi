import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { Pagination } from "@/components/catalog/pagination";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaymentStatus, Prisma } from "@/generated/prisma/client";
import { can } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { getPaymentAdapter } from "@/lib/payment/registry";
import { cn } from "@/lib/utils";
import { getPaymentConfig } from "@/lib/wallet/config";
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
const FILTERS = ["ALL", "review", "PAID", "WAITING_PAYMENT", "EXPIRED", "FAILED"] as const;
type Filter = (typeof FILTERS)[number];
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

  const where: Prisma.PaymentWhereInput =
    filter === "ALL" ? {} : filter === "review" ? { reviewFlag: true } : { status: filter };
  const size = 50;
  const [config, items, total, lastWebhook, stats] = await Promise.all([
    getPaymentConfig(),
    db.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * size,
      take: size,
      select: {
        id: true,
        reference: true,
        provider: true,
        providerReference: true,
        amount: true,
        fee: true,
        status: true,
        reviewFlag: true,
        createdAt: true,
        paidAt: true,
        user: { select: { email: true } },
      },
    }),
    db.payment.count({ where }),
    db.paymentWebhookEvent.findFirst({
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, provider: true },
    }),
    db.payment.aggregate({
      where: { status: "PAID", paidAt: { gte: daysAgo(30) } },
      _sum: { netAmount: true, fee: true },
      _count: true,
    }),
  ]);
  const adapter = getPaymentAdapter();
  const webhookUrl = `${env().APP_URL}/api/webhooks/payment/qrisgate`;
  const canConfigure = can(user.role, "payments.configure");
  const live = config.qrisEnabled && adapter !== null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Pembayaran</h1>
        <p className="text-body text-muted-foreground">
          Gateway QRIS, batas deposit, dan seluruh transaksi pembayaran.
        </p>
      </div>
      {pesan && MESSAGES[pesan] ? (
        <Alert variant={MESSAGES[pesan].tone}>
          {MESSAGES[pesan].text}
          {detail ? ` ${detail}` : ""}
        </Alert>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3">
        <Stat label="Deposit QRIS" value={live ? "Aktif" : "Nonaktif"} tone={live ? "ok" : "muted"} />
        <Stat
          label="Gateway"
          value={adapter ? adapter.name : "Belum terpasang"}
          tone={adapter ? "ok" : "muted"}
        />
        <Stat
          label="30 hari terakhir"
          value={`${stats._count} bayar · ${formatRupiah((stats._sum.netAmount ?? 0n) + (stats._sum.fee ?? 0n))}`}
          hint={`Diterima via webhook · biaya gateway ${formatRupiah(stats._sum.fee ?? 0n)}`}
        />
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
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
        <dl className="grid gap-2 text-body sm:grid-cols-[12rem_1fr]">
          <dt className="text-muted-foreground">Webhook URL</dt>
          <dd>
            <code className="break-all rounded-sm bg-secondary px-1.5 py-0.5 text-caption">{webhookUrl}</code>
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
          className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5"
        >
          <h2 className="text-h3">Pengaturan deposit</h2>
          <label className="flex items-center gap-2 text-label">
            <input
              type="checkbox"
              name="qrisEnabled"
              defaultChecked={config.qrisEnabled}
              className="size-4"
            />
            Aktifkan deposit QRIS untuk pelanggan
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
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

      <section className="flex flex-col gap-3">
        <h2 className="text-h3">Transaksi</h2>
        <nav aria-label="Filter pembayaran" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-1 border-b border-border">
            {FILTERS.map((f) => (
              <li key={f}>
                <Link
                  href={`/admin/pembayaran?filter=${f}`}
                  aria-current={filter === f ? "page" : undefined}
                  className={cn(
                    "inline-flex whitespace-nowrap border-b-2 px-3 py-2 text-label",
                    filter === f
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {FILTER_LABEL[f]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
            Belum ada transaksi.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-caption">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Kode</th>
                  <th className="px-3 py-2 font-medium">Pelanggan</th>
                  <th className="px-3 py-2 text-right font-medium">Nominal</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Dibuat</th>
                  <th className="px-3 py-2 font-medium">Dibayar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2">
                      <Link href={`/admin/deposits?q=${p.reference}`} className="font-mono underline">
                        {p.reference}
                      </Link>
                      <div className="text-muted-foreground">{p.provider}</div>
                    </td>
                    <td className="px-3 py-2">{p.user.email}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatRupiah(p.amount)}
                      {p.fee > 0n ? (
                        <div className="text-muted-foreground">biaya {formatRupiah(p.fee)}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      {STATUS_LABEL[p.status]}
                      {p.reviewFlag ? <div className="text-warning">perlu ditinjau</div> : null}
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
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
      <span className="text-caption text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-label",
          tone === "ok" && "text-success",
          tone === "muted" && "text-muted-foreground",
        )}
      >
        {value}
      </span>
      {hint ? <span className="text-caption text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 86400_000);
}

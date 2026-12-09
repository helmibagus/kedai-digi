import { CheckCircle2, ChevronLeft, QrCode, XCircle } from "lucide-react";
import { TrackEvent } from "@/components/analytics/track-event";
import { getUserDeposit } from "@/server/wallet/queries";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageSkeleton } from "@/components/account/app-shell";
import { PageHeader } from "@/components/account/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AutoRefresh } from "@/components/wallet/deposit-live";
import { QrisPayment } from "@/components/wallet/qris-payment";
import { requireUser } from "@/server/auth/session";
import { env } from "@/server/env";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { EXPIRY_GRACE_MS, expireStaleDeposits } from "@/server/payment/deposits";
import { getPaymentAdapter } from "@/server/payment/registry";
import { cancelDepositAction } from "../actions";

export const metadata: Metadata = { title: "Pembayaran deposit", robots: { index: false } };

export default function DepositPaymentPage({ params }: PageProps<"/dashboard/deposit/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DepositPayment params={params} />
    </Suspense>
  );
}

async function DepositPayment({ params }: Pick<PageProps<"/dashboard/deposit/[id]">, "params">) {
  const user = await requireUser("/dashboard/deposit");
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  // Kedaluwarsakan deposit lama milik pelanggan ini dulu, agar status yang tampil akurat.
  await expireStaleDeposits({ userId: user.id });
  const deposit = await getUserDeposit(user.id, id);
  if (!deposit) notFound();
  const payment = deposit.payment;
  const base = deposit.amount - (payment?.uniqueCode ?? 0n);
  const isDev = env().APP_ENV === "development" && getPaymentAdapter()?.code === "mock";

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href="/dashboard/deposit/history"
          className="inline-flex w-fit items-center gap-1 text-label text-muted-foreground hover:text-primary"
        >
          <ChevronLeft aria-hidden="true" className="size-4" /> Riwayat isi saldo
        </Link>
        <PageHeader
          icon={QrCode}
          title="Pembayaran isi saldo"
          description={
            payment ? (
              <>
                Kode pembayaran <span className="font-mono text-foreground">{payment.reference}</span>
              </>
            ) : undefined
          }
        />
      </div>

      {deposit.status === "PENDING" ? (
        <>
          <Alert variant="info">Menyiapkan kode QRIS…</Alert>
          <AutoRefresh
            untilIso={new Date(deposit.createdAt.getTime() + 10 * 60_000).toISOString()}
            intervalMs={2000}
          />
        </>
      ) : deposit.status === "WAITING_PAYMENT" && payment?.qrString && payment.expiresAt ? (
        !isPast(payment.expiresAt) ? (
          <>
            <TrackEvent
              name="deposit_created"
              params={{ currency: "IDR", value: Number(deposit.amount), payment_type: "QRIS" }}
              once={deposit.id}
            />
            <TrackEvent
              name="add_payment_info"
              params={{ currency: "IDR", value: Number(deposit.amount), payment_type: "QRIS" }}
              once={deposit.id}
            />
            <QrisPayment
              depositId={deposit.id}
              qrString={payment.qrString}
              total={deposit.amount}
              base={base}
              uniqueCode={payment.uniqueCode}
              expiresAt={payment.expiresAt}
              uniqueNote="Semuanya masuk ke saldo."
              cancel={{ action: cancelDepositAction, fields: { id: deposit.id }, label: "Batalkan" }}
              backPath={`/dashboard/deposit/${deposit.id}`}
              isDev={isDev}
              afterPay="Saldo masuk otomatis, biasanya dalam 1 menit. Halaman ini akan berubah sendiri."
            />
          </>
        ) : (
          <>
            <Alert variant="warning">
              Waktu pembayaran sudah habis. Kami masih memeriksa pembayaran yang mungkin baru masuk.
            </Alert>
            <AutoRefresh untilIso={new Date(payment.expiresAt.getTime() + EXPIRY_GRACE_MS).toISOString()} />
            <PaidButNotCredited reference={payment.reference} />
          </>
        )
      ) : deposit.status === "PAID" ? (
        <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6 text-center">
          <TrackEvent
            name="deposit_paid"
            params={{ currency: "IDR", value: Number(deposit.amount), payment_type: "QRIS" }}
            once={deposit.id}
          />
          <CheckCircle2 aria-hidden="true" className="mx-auto size-12 text-success" />
          <div className="flex flex-col gap-1">
            <p className="text-h2">Deposit berhasil</p>
            <p className="text-body text-muted-foreground">
              Saldo kamu bertambah <strong className="text-foreground">{formatRupiah(deposit.amount)}</strong>
              {deposit.paidAt ? ` pada ${formatDateTimeWib(deposit.paidAt)}` : ""}.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/produk">Mulai belanja</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/dashboard/wallet">Lihat saldo</Link>
            </Button>
          </div>
        </div>
      ) : deposit.status === "REJECTED" || deposit.reviewFlag ? (
        <Alert variant="warning">
          Pembayaran kamu sudah kami terima dan sedang ditinjau admin (misalnya karena nominal tidak sama
          dengan tagihan atau dibayar setelah waktu habis). Saldo akan disesuaikan setelah peninjauan; kamu
          tidak perlu membayar ulang.
        </Alert>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-lg border border-border bg-card p-5">
            <XCircle aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-muted-foreground" />
            <div className="flex flex-col gap-1">
              <p className="text-label">
                {deposit.status === "CANCELLED"
                  ? "Deposit dibatalkan."
                  : deposit.status === "FAILED"
                    ? "Deposit gagal dibuat."
                    : deposit.status === "REVERSED"
                      ? "Deposit dikembalikan oleh gateway."
                      : "Waktu pembayaran habis."}
              </p>
              <p className="text-body text-muted-foreground">
                Nominal {formatRupiah(deposit.amount)} · dibuat {formatDateTimeWib(deposit.createdAt)}
              </p>
            </div>
          </div>
          <Button asChild className="w-fit">
            <Link href="/dashboard/deposit">Isi saldo lagi</Link>
          </Button>
          {payment && deposit.status !== "FAILED" ? (
            <PaidButNotCredited reference={payment.reference} />
          ) : null}
        </div>
      )}
    </div>
  );
}

function PaidButNotCredited({ reference }: { reference: string }) {
  return (
    <p className="text-caption text-muted-foreground">
      Sudah membayar tapi saldo belum masuk? Jangan bayar ulang.{" "}
      <Link href="/kontak" className="underline">
        Hubungi kami
      </Link>{" "}
      dengan kode <span className="font-mono">{reference}</span> dan bukti bayar.
    </p>
  );
}

/** Di luar komponen: waktu sekarang dibaca saat request (halaman ini selalu dinamis). */
function isPast(d: Date): boolean {
  return d.getTime() <= Date.now();
}

import { CheckCircle2, Clock, Download, QrCode, Smartphone, XCircle } from "lucide-react";
import { TrackEvent } from "@/components/analytics/track-event";
import { getUserDeposit } from "@/server/wallet/queries";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Suspense } from "react";
import { z } from "zod";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AutoRefresh, Countdown } from "@/components/wallet/deposit-live";
import { requireUser } from "@/server/auth/session";
import { env } from "@/server/env";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { EXPIRY_GRACE_MS, expireStaleDeposits } from "@/server/payment/deposits";
import { getPaymentAdapter } from "@/server/payment/registry";
import { cancelDepositAction } from "../actions";
import { simulatePaymentAction } from "./dev-actions";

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
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/dashboard/deposit/history"
          className="text-caption text-muted-foreground hover:underline"
        >
          ← Riwayat deposit
        </Link>
        <h1 className="text-h1">Pembayaran deposit</h1>
        {payment ? (
          <p className="text-caption text-muted-foreground">
            Kode pembayaran <span className="font-mono text-foreground">{payment.reference}</span>
          </p>
        ) : null}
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
            <WaitingPayment
              depositId={deposit.id}
              qrString={payment.qrString}
              total={deposit.amount}
              base={base}
              uniqueCode={payment.uniqueCode}
              expiresAt={payment.expiresAt}
              isDev={isDev}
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
            <Link href="/dashboard/deposit">Buat deposit baru</Link>
          </Button>
          {payment && deposit.status !== "FAILED" ? (
            <PaidButNotCredited reference={payment.reference} />
          ) : null}
        </div>
      )}
    </div>
  );
}

async function WaitingPayment(props: {
  depositId: string;
  qrString: string;
  total: bigint;
  base: bigint;
  uniqueCode: bigint;
  expiresAt: Date;
  isDev: boolean;
}) {
  const [svg, png] = await Promise.all([
    QRCode.toString(props.qrString, { type: "svg", margin: 2, errorCorrectionLevel: "M" }),
    QRCode.toDataURL(props.qrString, { margin: 4, width: 720, errorCorrectionLevel: "M" }),
  ]);
  return (
    <>
      <AutoRefresh untilIso={new Date(props.expiresAt.getTime() + EXPIRY_GRACE_MS).toISOString()} />
      <section className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-caption text-muted-foreground">Bayar tepat</p>
          <p className="text-display tabular-nums" data-testid="amount-to-pay">
            {formatRupiah(props.total)}
          </p>
          {props.uniqueCode > 0n ? (
            <p className="text-caption text-muted-foreground">
              {formatRupiah(props.base)} + kode unik {formatRupiah(props.uniqueCode)} · semuanya masuk ke
              saldo
            </p>
          ) : null}
        </div>

        <div className="mx-auto w-full max-w-72 rounded-md bg-white p-2">
          <div
            role="img"
            aria-label={`Kode QRIS untuk membayar ${formatRupiah(props.total)}`}
            className="[&>svg]:h-auto [&>svg]:w-full"
            // SVG dibuat server dari string QRIS gateway oleh pustaka qrcode, bukan input pengguna.
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>

        <p className="flex items-center justify-center gap-2 text-label">
          <Clock aria-hidden="true" className="size-4 text-primary" /> Bayar dalam{" "}
          <Countdown expiresAt={props.expiresAt.toISOString()} />
        </p>
        <p className="-mt-3 text-center text-caption text-muted-foreground">
          Berlaku sampai {formatDateTimeWib(props.expiresAt)}
        </p>

        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline">
            <a href={png} download={`qris-kedai-digi-${props.total}.png`}>
              <Download aria-hidden="true" /> Simpan QR
            </a>
          </Button>
          <form action={cancelDepositAction}>
            <input type="hidden" name="id" value={props.depositId} />
            <Button type="submit" variant="ghost">
              Batalkan
            </Button>
          </form>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 text-h3">
          <Smartphone aria-hidden="true" className="size-5 text-primary" /> Cara bayar
        </h2>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body">
          <li>Buka aplikasi bank atau e-wallet (GoPay, OVO, DANA, ShopeePay, m-banking, dll.).</li>
          <li>
            Pilih <strong>Scan/Bayar QRIS</strong>, lalu pindai kode di atas. Kalau membuka dari HP ini, pakai{" "}
            <strong>Simpan QR</strong> lalu unggah gambarnya dari galeri.
          </li>
          <li>
            Pastikan nominal <strong className="tabular-nums">{formatRupiah(props.total)}</strong> tepat
            sampai digit terakhir, lalu bayar.
          </li>
          <li>Saldo masuk otomatis, biasanya dalam 1 menit. Halaman ini akan berubah sendiri.</li>
        </ol>
      </section>

      {props.isDev ? (
        <form
          action={simulatePaymentAction}
          className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-border p-3"
        >
          <input type="hidden" name="id" value={props.depositId} />
          <span className="text-caption text-muted-foreground">Mode development (gateway tiruan):</span>
          <Button type="submit" name="event" value="paid" variant="secondary" size="sm">
            <QrCode aria-hidden="true" /> Simulasikan pembayaran
          </Button>
          <Button type="submit" name="event" value="expired" variant="ghost" size="sm">
            Simulasikan kedaluwarsa
          </Button>
        </form>
      ) : null}
    </>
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

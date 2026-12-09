import { CircleAlert, FileText, Loader2, ShieldAlert } from "lucide-react";
import { TrackEvent } from "@/components/analytics/track-event";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ProductLogo } from "@/components/catalog/product-logo";
import { DeliveryReveal } from "@/components/orders/delivery-reveal";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AutoRefresh } from "@/components/wallet/deposit-live";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { syncOrderItem } from "@/server/orders/fulfillment";
import { getUserOrder } from "@/server/orders/queries";
import { ORDER_STATUS_LABEL } from "@/server/orders/rules";
import { QrisPayment } from "@/components/wallet/qris-payment";
import { env } from "@/server/env";
import { expireStaleDeposits } from "@/server/payment/deposits";
import { getPaymentAdapter } from "@/server/payment/registry";
import { cancelQrisOrderAction, revealDeliveryAction } from "../actions";

export const metadata: Metadata = { title: "Detail pesanan", robots: { index: false } };

export default function OrderDetailPage({ params }: PageProps<"/dashboard/pesanan/[orderNumber]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrderDetail params={params} />
    </Suspense>
  );
}

async function OrderDetail({ params }: Pick<PageProps<"/dashboard/pesanan/[orderNumber]">, "params">) {
  const user = await requireUser("/dashboard/pesanan");
  const { orderNumber } = await params;
  if (!/^KD-\d{6}-[A-Z2-9]{6}$/.test(orderNumber)) notFound();
  let order = await getUserOrder(user.id, orderNumber);
  if (!order) notFound();
  if (order.status === "PENDING_PAYMENT") {
    // Tagihan QRIS yang lewat waktu → pesanan dibatalkan dulu agar status yang tampil akurat.
    await expireStaleDeposits({ userId: user.id });
    order = (await getUserOrder(user.id, orderNumber))!;
  }
  const qris = order.paymentMethod === "DIRECT_QRIS";
  const pay = order.payment;
  const waitingQris =
    qris &&
    order.status === "PENDING_PAYMENT" &&
    pay?.status === "WAITING_PAYMENT" &&
    pay.qrString &&
    pay.expiresAt &&
    pay.deposit
      ? { ...pay, qrString: pay.qrString, expiresAt: pay.expiresAt, depositId: pay.deposit.id }
      : null;

  const processing = order.items.filter((i) => i.status === "PROCESSING");
  if (processing.length) {
    // Cek status supplier SETELAH respons terkirim (tidak memperlambat halaman);
    // AutoRefresh memuat ulang beberapa detik kemudian untuk menampilkan hasilnya.
    after(async () => {
      for (const item of processing) await syncOrderItem(item.id);
    });
  }
  const refundTotal = order.items.flatMap((i) => i.refunds).reduce((sum, r) => sum + r.amount, 0n);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {processing.length ? <AutoRefresh untilIso={refreshUntil(order.createdAt)} intervalMs={4000} /> : null}
      {order.status === "COMPLETED" || order.status === "PARTIAL" ? (
        <TrackEvent
          name="purchase"
          params={{
            currency: "IDR",
            transaction_id: order.orderNumber,
            value: Number(order.totalAmount - refundTotal),
            items: order.items.map((i) => ({
              item_id: i.product.slug,
              item_name: presentName(i.productName).title,
              price: Number(i.unitPrice),
              quantity: i.quantity,
            })),
          }}
          once={order.orderNumber}
        />
      ) : null}
      {refundTotal > 0n ? (
        <TrackEvent
          name="refund"
          params={{ currency: "IDR", transaction_id: order.orderNumber, value: Number(refundTotal) }}
          once={`${order.orderNumber}:${refundTotal}`}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <Link href="/dashboard/pesanan" className="text-caption text-muted-foreground hover:underline">
          ← Pesanan saya
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-mono text-h2">{order.orderNumber}</h1>
          <OrderStatusBadge status={order.status} className="text-label" />
        </div>
        <p className="text-caption text-muted-foreground">
          Dibuat {formatDateTimeWib(order.createdAt)}, {qris ? "bayar langsung QRIS" : "dibayar dengan saldo"},
          total {formatRupiah(order.totalAmount)}
        </p>
      </div>

      {waitingQris ? (
        <QrisPayment
          depositId={waitingQris.depositId}
          qrString={waitingQris.qrString}
          total={waitingQris.amount}
          base={order.totalAmount}
          uniqueCode={waitingQris.uniqueCode}
          expiresAt={waitingQris.expiresAt}
          uniqueNote="Kode unik masuk ke saldo kamu."
          cancel={{ action: cancelQrisOrderAction, fields: { orderNumber: order.orderNumber }, label: "Batalkan pesanan" }}
          backPath={`/dashboard/pesanan/${order.orderNumber}`}
          isDev={env().APP_ENV === "development" && getPaymentAdapter()?.code === "mock"}
          afterPay="Pesanan diproses otomatis begitu pembayaran masuk, biasanya dalam 1 menit. Halaman ini berubah sendiri."
        />
      ) : order.status === "PENDING_PAYMENT" ? (
        <>
          <AutoRefresh untilIso={refreshUntil(order.createdAt)} intervalMs={3000} />
          <Alert variant="info">
            <Loader2 aria-hidden="true" className="animate-spin" />
            Menyiapkan kode QRIS atau memeriksa pembayaran. Halaman ini diperbarui otomatis.
          </Alert>
        </>
      ) : qris && order.status === "CANCELLED" ? (
        <Alert variant="warning">
          Pesanan dibatalkan karena pembayaran QRIS tidak selesai.
          {pay?.deposit?.status === "PAID"
            ? " Pembayaran yang sudah masuk aman sebagai saldo kamu."
            : " Kalau kamu sudah terlanjur membayar, jangan bayar ulang: dana akan ditinjau dan masuk ke saldo."}{" "}
          <Link href={`/produk/${order.items[0]?.product.slug ?? ""}`} className="font-semibold underline">
            Pesan lagi
          </Link>
        </Alert>
      ) : order.status === "PROCESSING" ? (
        <Alert variant="info">
          <Loader2 aria-hidden="true" className="animate-spin" />
          Pesanan sedang diproses penyedia. Halaman ini akan diperbarui otomatis.
        </Alert>
      ) : order.status === "UNKNOWN" ? (
        <Alert variant="warning">
          Kami sedang memastikan status pesanan ini ke penyedia. Saldo kamu aman: bila pesanan ternyata gagal,
          dananya dikembalikan ke saldo.
        </Alert>
      ) : refundTotal > 0n ? (
        <Alert variant="success">{formatRupiah(refundTotal)} sudah dikembalikan ke saldo kamu.</Alert>
      ) : null}

      {order.items.map((item) => {
        const { title } = presentName(item.productName);
        const payload = item.deliveryPayload;
        return (
          <section key={item.id} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
            <div className="flex items-start gap-3">
              <ProductLogo category={item.product.category?.name} name={item.productName} size="md" />
              <div className="min-w-0 flex-1">
                <Link href={`/produk/${item.product.slug}`} className="text-label hover:underline">
                  {title}
                </Link>
                <p className="text-caption text-muted-foreground">
                  {item.quantity} × {formatRupiah(item.unitPrice)}
                  {item.listUnitPrice ? ` (harga normal ${formatRupiah(item.listUnitPrice)}, potongan level)` : ""}
                  {item.status === "PARTIAL" && item.remains ? ` · ${item.remains} item tidak terproses` : ""}
                </p>
              </div>
              <span className="text-caption text-muted-foreground">
                {ORDER_STATUS_LABEL[item.status].label}
              </span>
            </div>

            {payload && !payload.purgedAt ? (
              <div className="flex flex-col gap-2">
                <h2 className="text-label">Data pesanan</h2>
                <DeliveryReveal
                  itemId={item.id}
                  hint={payload.maskedHint ?? ""}
                  fileBase={`/dashboard/pesanan/${order.orderNumber}/file/${item.id}`}
                  reveal={revealDeliveryAction}
                />
              </div>
            ) : payload?.purgedAt ? (
              <p className="text-caption text-muted-foreground">
                Data pesanan sudah dihapus sesuai masa retensi.
              </p>
            ) : item.status === "PROCESSING" ? (
              <p className="flex items-center gap-2 text-body text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Menunggu data dari penyedia…
              </p>
            ) : null}

            {item.refunds.length ? (
              <ul className="flex flex-col gap-1 border-t border-border pt-3 text-caption">
                {item.refunds.map((r, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">
                      Refund ke saldo · {formatDateTimeWib(r.createdAt)}
                    </span>
                    <span className="tabular-nums text-success">+{formatRupiah(r.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}

      {order.items.some((i) => i.deliveryPayload) ? (
        <div className="flex gap-3 rounded-lg border border-border bg-card p-4 text-body">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
          <p>
            Produk dijual tanpa garansi. Segera periksa dan amankan akun (ganti password, aktifkan 2FA bila
            tersedia). Jangan bagikan data ini ke siapa pun, termasuk yang mengaku CS Kedai Digi.
          </p>
        </div>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-h3">Riwayat status</h2>
        <ol className="flex flex-col gap-2 border-l-2 border-border pl-4">
          {order.statusHistory.map((h, i) => (
            <li key={i} className="text-body">
              <span className="text-label">{ORDER_STATUS_LABEL[h.toStatus].label}</span>{" "}
              <span className="text-caption text-muted-foreground">{formatDateTimeWib(h.createdAt)}</span>
              {h.note ? <p className="text-caption text-muted-foreground">{publicNote(h.note)}</p> : null}
            </li>
          ))}
        </ol>
      </section>

      <div className="flex flex-wrap gap-2">
        {order.invoice ? (
          <Button asChild variant="outline">
            <Link href={`/dashboard/pesanan/${order.orderNumber}/invoice`}>
              <FileText aria-hidden="true" /> Invoice {order.invoice.invoiceNumber}
            </Link>
          </Button>
        ) : null}
        <Button asChild variant="ghost">
          <Link href={`/dashboard/bantuan/baru?pesanan=${order.orderNumber}`}>
            <CircleAlert aria-hidden="true" /> Ada masalah dengan pesanan?
          </Link>
        </Button>
      </div>
    </div>
  );
}

/** Catatan internal (mis. pesan error supplier) tidak ditampilkan mentah ke pelanggan. */
function publicNote(note: string): string | null {
  if (/^Refund /.test(note) || note === "Dibayar dengan saldo") return note;
  return null;
}

function refreshUntil(createdAt: Date): string {
  return new Date(createdAt.getTime() + 2 * 3600_000).toISOString();
}

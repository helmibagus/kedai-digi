import { Check, ChevronLeft, CircleAlert, FileText, Loader2, ShieldAlert, X } from "lucide-react";
import { TrackEvent } from "@/components/analytics/track-event";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Fragment, Suspense } from "react";
import type { OrderStatus } from "@/generated/prisma/enums";
import { cn } from "@/shared/utils";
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
    <div className="flex flex-col gap-6">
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
      <div className="flex flex-col gap-3">
        <Link
          href="/dashboard/pesanan"
          className="inline-flex w-fit items-center gap-1 text-label text-muted-foreground hover:text-primary"
        >
          <ChevronLeft aria-hidden="true" className="size-4" /> Pesanan saya
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-h1 leading-tight">
              {order.items[0] ? presentName(order.items[0].productName).title : "Pesanan"}
            </h1>
            <p className="text-caption text-muted-foreground">
              <span className="font-mono">{order.orderNumber}</span>, dibuat{" "}
              {formatDateTimeWib(order.createdAt)}
            </p>
          </div>
          <OrderStatusBadge status={order.status} className="px-3 py-1 text-label" />
        </div>
      </div>

      <StatusSteps status={order.status} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {waitingQris ? (
            <QrisPayment
              depositId={waitingQris.depositId}
              qrString={waitingQris.qrString}
              total={waitingQris.amount}
              base={order.totalAmount}
              uniqueCode={waitingQris.uniqueCode}
              expiresAt={waitingQris.expiresAt}
              uniqueNote="Kode unik masuk ke saldo kamu."
              cancel={{
                action: cancelQrisOrderAction,
                fields: { orderNumber: order.orderNumber },
                label: "Batalkan pesanan",
              }}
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
              <Link
                href={`/produk/${order.items[0]?.product.slug ?? ""}`}
                className="font-semibold underline"
              >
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
              Kami sedang memastikan status pesanan ini ke penyedia. Saldo kamu aman: bila pesanan ternyata
              gagal, dananya dikembalikan ke saldo.
            </Alert>
          ) : refundTotal > 0n ? (
            <Alert variant="success">{formatRupiah(refundTotal)} sudah dikembalikan ke saldo kamu.</Alert>
          ) : null}

          {order.items.map((item) => {
            const { title } = presentName(item.productName);
            const payload = item.deliveryPayload;
            return (
              <section key={item.id} className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-kartu">
                <div className="flex items-start gap-3">
                  <ProductLogo category={item.product.category?.name} name={item.productName} size="md" />
                  <div className="min-w-0 flex-1">
                    <Link href={`/produk/${item.product.slug}`} className="text-label hover:underline">
                      {title}
                    </Link>
                    <p className="text-caption text-muted-foreground">
                      {item.quantity} × {formatRupiah(item.unitPrice)}
                      {item.listUnitPrice
                        ? ` (harga normal ${formatRupiah(item.listUnitPrice)}, potongan level)`
                        : ""}
                      {item.status === "PARTIAL" && item.remains
                        ? `, ${item.remains} item tidak terproses`
                        : ""}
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
                    <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Menunggu data dari
                    penyedia…
                  </p>
                ) : null}

                {item.refunds.length ? (
                  <ul className="flex flex-col gap-1 border-t border-border pt-3 text-caption">
                    {item.refunds.map((r, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span className="text-muted-foreground">
                          Refund ke saldo, {formatDateTimeWib(r.createdAt)}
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
                Produk dijual tanpa garansi. Segera periksa dan amankan akun (ganti password, aktifkan 2FA
                bila tersedia). Jangan bagikan data ini ke siapa pun, termasuk yang mengaku CS Kedai Digi.
              </p>
            </div>
          ) : null}

          <section className="flex flex-col gap-3">
            <h2 className="text-h3">Riwayat status</h2>
            <ol className="flex flex-col">
              {order.statusHistory.map((h, i) => {
                const tone = ORDER_STATUS_LABEL[h.toStatus].tone;
                const last = i === order.statusHistory.length - 1;
                return (
                  <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                    {!last ? (
                      <span aria-hidden="true" className="absolute left-[5px] top-4 h-full w-0.5 bg-garis" />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "relative mt-1.5 size-3 shrink-0 rounded-full ring-4 ring-background",
                        tone === "ok" && "bg-hijau-daun",
                        tone === "wait" && "bg-kunyit",
                        tone === "bad" && "bg-destructive",
                        tone === "muted" && "bg-muted-foreground",
                      )}
                    />
                    <span className="flex flex-col">
                      <span className="text-label">{ORDER_STATUS_LABEL[h.toStatus].label}</span>
                      <span className="text-caption text-muted-foreground">
                        {formatDateTimeWib(h.createdAt)}
                      </span>
                      {h.note && publicNote(h.note) ? (
                        <span className="text-caption text-muted-foreground">{publicNote(h.note)}</span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          <figure className="kd-struk bg-card px-5 pt-5 shadow-kartu">
            <figcaption className="flex items-baseline justify-between gap-3 border-b border-dashed border-garis pb-3">
              <span className="text-label">Struk pesanan</span>
              <span className="font-mono text-caption text-muted-foreground">{order.orderNumber}</span>
            </figcaption>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-4 text-body">
              {order.items.map((i) => (
                <Fragment key={i.id}>
                  <dt className="min-w-0 truncate">
                    {presentName(i.productName).title}
                    {i.quantity > 1 ? ` ×${i.quantity}` : ""}
                  </dt>
                  <dd className="text-right tabular-nums">
                    {formatRupiah((i.listUnitPrice ?? i.unitPrice) * BigInt(i.quantity))}
                  </dd>
                </Fragment>
              ))}
              {order.discountAmount > 0n ? (
                <>
                  <dt className="text-success">Diskon level {order.loyaltyLevel}</dt>
                  <dd className="text-right text-success tabular-nums">
                    −{formatRupiah(order.discountAmount)}
                  </dd>
                </>
              ) : null}
              <dt className="border-t border-dashed border-garis pt-2 text-label">Total</dt>
              <dd className="border-t border-dashed border-garis pt-2 text-right text-h3 tabular-nums">
                {formatRupiah(order.totalAmount)}
              </dd>
              {refundTotal > 0n ? (
                <>
                  <dt className="text-success">Dikembalikan ke saldo</dt>
                  <dd className="text-right text-success tabular-nums">+{formatRupiah(refundTotal)}</dd>
                </>
              ) : null}
            </dl>
            <p className="border-t border-dashed border-garis pt-3 text-caption text-muted-foreground">
              {qris ? "Dibayar langsung dengan QRIS" : "Dibayar dengan saldo Kedai Digi"}
            </p>
          </figure>
          <div className="flex flex-col gap-2">
            {order.invoice ? (
              <Button asChild variant="outline" className="w-full">
                <Link href={`/dashboard/pesanan/${order.orderNumber}/invoice`}>
                  <FileText aria-hidden="true" /> Invoice {order.invoice.invoiceNumber}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost" className="w-full">
              <Link href={`/dashboard/bantuan/baru?pesanan=${order.orderNumber}`}>
                <CircleAlert aria-hidden="true" /> Ada masalah dengan pesanan?
              </Link>
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

const STEPS = ["Pesanan dibuat", "Dibayar", "Diproses penyedia", "Data diterima"] as const;

/** Langkah pesanan: selesai (centang), berjalan (berputar), gagal (silang), belum (nomor). */
function StatusSteps({ status }: { status: OrderStatus }) {
  // reached = jumlah langkah yang sudah selesai; failAt = langkah yang gagal (bila ada).
  const map: Record<OrderStatus, { reached: number; failAt?: number; note?: string }> = {
    PENDING_PAYMENT: { reached: 1 },
    PENDING: { reached: 2 },
    PROCESSING: { reached: 2 },
    UNKNOWN: { reached: 2 },
    COMPLETED: { reached: 4 },
    PARTIAL: { reached: 4, note: "Sebagian item tidak terproses dan dananya dikembalikan ke saldo." },
    FAILED: { reached: 2, failAt: 2 },
    REFUNDED: { reached: 2, failAt: 2 },
    CANCELLED: { reached: 1, failAt: 1 },
  };
  const { reached, failAt, note } = map[status];
  const state = STEPS.map((_, i) =>
    failAt === i
      ? "failed"
      : i < reached
        ? "done"
        : i === reached && failAt === undefined
          ? "current"
          : "todo",
  );
  return (
    <div className="rounded-2xl bg-card p-4 shadow-kartu sm:p-5">
      <ol className="grid grid-cols-4 gap-0">
        {STEPS.map((label, i) => {
          const st = state[i];
          return (
            <li key={label} className="flex flex-col items-center gap-2 text-center">
              <span className="flex w-full items-center">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1 flex-1",
                    i === 0 ? "invisible" : st !== "todo" ? "bg-hijau-kedai" : "bg-garis",
                  )}
                />
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-full border-2",
                    st === "done" && "border-hijau-kedai bg-hijau-kedai text-putih",
                    st === "failed" && "border-destructive bg-destructive text-putih",
                    st === "current" && "border-kunyit bg-kunyit-muda text-tinta",
                    st === "todo" && "border-garis bg-card text-muted-foreground",
                  )}
                >
                  {st === "done" ? (
                    <Check aria-hidden="true" className="size-4" strokeWidth={3} />
                  ) : st === "failed" ? (
                    <X aria-hidden="true" className="size-4" strokeWidth={3} />
                  ) : st === "current" ? (
                    <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <span className="text-caption font-bold">{i + 1}</span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1 flex-1",
                    i === STEPS.length - 1
                      ? "invisible"
                      : state[i + 1] !== "todo"
                        ? "bg-hijau-kedai"
                        : "bg-garis",
                  )}
                />
              </span>
              <span
                className={cn(
                  "px-1 text-caption font-semibold leading-tight sm:text-label",
                  st === "todo" && "text-muted-foreground",
                  st === "failed" && "text-destructive",
                )}
              >
                {st === "failed" ? (status === "CANCELLED" ? "Dibatalkan" : "Gagal, dana kembali") : label}
                <span className="sr-only">
                  {st === "done"
                    ? " (selesai)"
                    : st === "current"
                      ? " (sedang berjalan)"
                      : st === "failed"
                        ? " (gagal)"
                        : ""}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      {note ? <p className="mt-3 text-center text-caption text-muted-foreground">{note}</p> : null}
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

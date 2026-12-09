import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { AdminReveal } from "@/components/orders/admin-reveal";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { AdminHeader, DetailList } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { getAdminOrder } from "@/server/orders/queries";
import { ORDER_STATUS_LABEL } from "@/server/orders/rules";
import { cn } from "@/shared/utils";
import {
  adminRevealAction,
  approveRefundAction,
  failUnknownAction,
  linkSupplierOrderAction,
  manualRefundAction,
  rejectRefundAction,
  requestRefundAction,
  syncItemAction,
} from "../actions";

export const metadata: Metadata = { title: "Detail pesanan" };

const REFUND_STATUS = {
  PENDING_APPROVAL: "menunggu persetujuan",
  APPROVED: "disetujui",
  COMPLETED: "selesai",
  REJECTED: "ditolak",
} as const;

const MESSAGES: Record<string, { tone: "success" | "warning"; text: string }> = {
  "sync-ok": { tone: "success", text: "Status diambil dari supplier." },
  "sync-lewati": {
    tone: "warning",
    text: "Item belum punya nomor pesanan supplier atau supplier tidak aktif.",
  },
  "sync-gagal": { tone: "warning", text: "Supplier tidak bisa dihubungi. Coba lagi nanti." },
  terhubung: { tone: "success", text: "Nomor pesanan supplier dihubungkan; status diperbarui." },
  "gagal-refund": { tone: "success", text: "Item ditandai gagal dan dana dikembalikan ke saldo pelanggan." },
  "refund-ok": { tone: "success", text: "Refund dikirim ke saldo pelanggan." },
  "refund-ganda": { tone: "warning", text: "Refund ini sudah diproses sebelumnya." },
  "refund-diajukan": {
    tone: "success",
    text: "Pengajuan refund dikirim. Saldo pelanggan berubah setelah disetujui FINANCE/ADMIN.",
  },
  "refund-ditolak": { tone: "success", text: "Pengajuan refund ditolak." },
  "reauth-gagal": { tone: "warning", text: "Password atau kode 2FA salah. Aksi tidak dijalankan." },
  "reauth-limit": { tone: "warning", text: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
};

export default function AdminOrderPage({ params, searchParams }: PageProps<"/admin/pesanan/[orderNumber]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminOrder params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminOrder({ params, searchParams }: PageProps<"/admin/pesanan/[orderNumber]">) {
  const user = await requirePermission("orders.view");
  const { orderNumber } = await params;
  const sp = await searchParams;
  const pesan = Array.isArray(sp.pesan) ? sp.pesan[0] : sp.pesan;
  const order = await getAdminOrder(orderNumber);
  if (!order) notFound();
  const canRefund = can(user.role, "refund.process");
  const canRequestRefund = can(user.role, "refund.request");
  const canReveal = can(user.role, "delivery.reveal");
  const msg = pesan ? (MESSAGES[pesan] ?? { tone: "warning" as const, text: pesan.slice(0, 200) }) : null;

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        back={{ href: "/admin/pesanan", label: "Semua pesanan" }}
        title={order.orderNumber}
        mono
        meta={<OrderStatusBadge status={order.status} />}
        actions={
          <Link
            href={`/admin/pelanggan/${order.user.id}`}
            className="inline-flex min-h-9 items-center rounded-lg border border-garis bg-card px-3 text-label font-medium hover:border-hijau-kedai"
          >
            Lihat pelanggan
          </Link>
        }
      />
      {msg ? <Alert variant={msg.tone}>{msg.text}</Alert> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-5">
          {order.items.map((item) => {
            const so = item.supplierOrders[0];
            const refunded = item.refunds
              .filter((r) => r.status === "COMPLETED")
              .reduce((s, r) => s + r.amount, 0n);
            const pendingRefunds = item.refunds.filter((r) => r.status === "PENDING_APPROVAL");
            const pendingTotal = pendingRefunds.reduce((s, r) => s + r.amount, 0n);
            const value = item.unitPrice * BigInt(item.quantity);
            return (
              <section
                key={item.id}
                className="flex flex-col gap-5 rounded-xl border border-garis bg-card p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="min-w-0 text-h3 leading-snug">{presentName(item.productName).title}</h2>
                  <OrderStatusBadge status={item.status} />
                </div>
                <dl className="grid grid-cols-3 divide-x divide-garis rounded-lg bg-krem text-center">
                  <div className="px-2 py-3">
                    <dt className="text-caption text-muted-foreground">Jual</dt>
                    <dd className="text-label font-bold tabular-nums">
                      {item.quantity} × {formatRupiah(item.unitPrice)}
                    </dd>
                  </div>
                  <div className="px-2 py-3">
                    <dt className="text-caption text-muted-foreground">Modal</dt>
                    <dd className="text-label font-bold tabular-nums">{formatRupiah(item.supplierCost)}</dd>
                  </div>
                  <div className="px-2 py-3">
                    <dt className="text-caption text-muted-foreground">Margin</dt>
                    <dd
                      className={cn(
                        "text-label font-bold tabular-nums",
                        value - item.supplierCost < 0n ? "text-destructive" : "text-hijau-daun",
                      )}
                    >
                      {formatRupiah(value - item.supplierCost)}
                    </dd>
                  </div>
                </dl>

                <dl className="grid gap-x-6 gap-y-2.5 text-caption sm:grid-cols-[11rem_1fr]">
                  <dt className="text-muted-foreground">Supplier</dt>
                  <dd>
                    {so ? `${so.supplier.name}, status ${so.status}, percobaan kirim ${so.attempts}` : "—"}
                  </dd>
                  <dt className="text-muted-foreground">Nomor pesanan supplier</dt>
                  <dd className="font-mono">{so?.externalOrderId ?? "—"}</dd>
                  <dt className="text-muted-foreground">Respons terakhir</dt>
                  <dd>
                    {so?.lastResponse ? (
                      <code className="block max-h-24 overflow-auto rounded-md bg-krem px-2 py-1 font-mono text-[0.75rem] break-all">
                        {JSON.stringify(so.lastResponse)}
                      </code>
                    ) : (
                      "—"
                    )}
                  </dd>
                  <dt className="text-muted-foreground">Dicek terakhir</dt>
                  <dd>{so?.lastCheckedAt ? formatDateTimeWib(so.lastCheckedAt) : "—"}</dd>
                  <dt className="text-muted-foreground">Data pesanan</dt>
                  <dd>
                    {item.deliveryPayload
                      ? `${item.deliveryPayload.maskedHint ?? "ada"}, dibuka ${item.deliveryPayload._count.accessLogs}×`
                      : "belum ada"}
                  </dd>
                  <dt className="text-muted-foreground">Refund</dt>
                  <dd>
                    {item.refunds.length
                      ? item.refunds
                          .map((r) => `${formatRupiah(r.amount)} (${REFUND_STATUS[r.status]}, ${r.reason})`)
                          .join("; ")
                      : "—"}
                  </dd>
                </dl>

                <div className="flex flex-wrap gap-2">
                  {so?.externalOrderId ? (
                    <form action={syncItemAction}>
                      <input type="hidden" name="itemId" value={item.id} />
                      <Button type="submit" variant="outline" size="sm">
                        Cek status di supplier
                      </Button>
                    </form>
                  ) : null}
                </div>

                {item.status === "UNKNOWN" && canRefund ? (
                  <div className="grid gap-4 rounded-lg border border-kunyit/60 bg-kunyit-muda/60 p-4 lg:grid-cols-2">
                    <p className="text-body lg:col-span-2">
                      Status tidak pasti. Buka dashboard HStockPlus → riwayat pesanan sekitar{" "}
                      {formatDateTimeWib(order.createdAt)}, cari pesanan {item.quantity} item untuk produk
                      ini.
                    </p>
                    <form action={linkSupplierOrderAction} className="flex flex-col gap-2">
                      <input type="hidden" name="itemId" value={item.id} />
                      <p className="text-label">Ada di supplier → hubungkan</p>
                      <Input
                        name="externalOrderId"
                        inputMode="numeric"
                        placeholder="Nomor pesanan supplier"
                        required
                      />
                      <ReauthFields id={`link-${item.id}`} />
                      <Button type="submit" size="sm" className="w-fit">
                        Hubungkan & cek status
                      </Button>
                    </form>
                    <form action={failUnknownAction} className="flex flex-col gap-2">
                      <input type="hidden" name="itemId" value={item.id} />
                      <p className="text-label">Tidak ada di supplier → gagal & refund</p>
                      <Input
                        name="note"
                        placeholder="Catatan pengecekan"
                        required
                        minLength={5}
                        maxLength={300}
                      />
                      <ReauthFields id={`fail-${item.id}`} />
                      <Button type="submit" size="sm" variant="destructive" className="w-fit">
                        Refund {formatRupiah(value - refunded)}
                      </Button>
                    </form>
                  </div>
                ) : null}

                {pendingRefunds.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col gap-3 rounded-lg border border-kunyit/60 bg-kunyit-muda/60 p-4"
                  >
                    <p className="text-body">
                      Pengajuan refund <span className="font-semibold">{formatRupiah(r.amount)}</span> oleh{" "}
                      {r.requestedBy?.email ?? "staf"}, {formatDateTimeWib(r.createdAt)}
                      <br />
                      <span className="text-caption text-muted-foreground">Alasan: {r.reason}</span>
                    </p>
                    {canRefund && r.requestedById !== user.id ? (
                      <div className="grid gap-4 lg:grid-cols-2">
                        <form action={approveRefundAction} className="flex flex-col gap-2">
                          <input type="hidden" name="itemId" value={item.id} />
                          <input type="hidden" name="refundId" value={r.id} />
                          <ReauthFields id={`approve-${r.id}`} />
                          <Button type="submit" size="sm" className="w-fit">
                            Setujui & kirim ke saldo
                          </Button>
                        </form>
                        <form action={rejectRefundAction} className="flex flex-col gap-2">
                          <input type="hidden" name="itemId" value={item.id} />
                          <input type="hidden" name="refundId" value={r.id} />
                          <Input
                            name="note"
                            placeholder="Alasan penolakan"
                            required
                            minLength={5}
                            maxLength={300}
                          />
                          <Button type="submit" size="sm" variant="outline" className="w-fit">
                            Tolak
                          </Button>
                        </form>
                      </div>
                    ) : (
                      <p className="text-caption text-muted-foreground">
                        Menunggu persetujuan FINANCE/ADMIN (bukan pengaju).
                      </p>
                    )}
                  </div>
                ))}

                {canRequestRefund &&
                !canRefund &&
                item.status !== "UNKNOWN" &&
                item.status !== "PROCESSING" &&
                refunded + pendingTotal < value ? (
                  <details className="kd-accordion group rounded-lg border border-garis bg-krem/50 px-4 py-3">
                    <summary className="cursor-pointer text-label font-semibold">
                      Ajukan refund (maks. {formatRupiah(value - refunded - pendingTotal)})
                    </summary>
                    <form action={requestRefundAction} className="mt-3 flex flex-col gap-2">
                      <input type="hidden" name="itemId" value={item.id} />
                      <input type="hidden" name="requestKey" value={randomUUID()} />
                      <Input
                        name="amount"
                        inputMode="numeric"
                        placeholder="Nominal"
                        required
                        className="w-44"
                      />
                      <Input
                        name="reason"
                        placeholder="Alasan (mis. tiket #…, produk tidak bisa login)"
                        required
                        minLength={5}
                        maxLength={300}
                      />
                      <Button type="submit" size="sm" className="w-fit">
                        Ajukan ke FINANCE
                      </Button>
                    </form>
                  </details>
                ) : null}

                {canRefund &&
                item.status !== "UNKNOWN" &&
                item.status !== "PROCESSING" &&
                refunded < value ? (
                  <details className="kd-accordion group rounded-lg border border-garis bg-krem/50 px-4 py-3">
                    <summary className="cursor-pointer text-label font-semibold">
                      Refund manual (maks. {formatRupiah(value - refunded)})
                    </summary>
                    <form action={manualRefundAction} className="mt-3 flex flex-col gap-2">
                      <input type="hidden" name="itemId" value={item.id} />
                      <input type="hidden" name="requestKey" value={randomUUID()} />
                      <Input
                        name="amount"
                        inputMode="numeric"
                        placeholder="Nominal"
                        required
                        className="w-44"
                      />
                      <Input
                        name="reason"
                        placeholder="Alasan (mis. supplier refund, tiket #…)"
                        required
                        minLength={5}
                        maxLength={300}
                      />
                      <ReauthFields id={`refund-${item.id}`} />
                      <Button type="submit" size="sm" className="w-fit">
                        Refund ke saldo
                      </Button>
                    </form>
                  </details>
                ) : null}

                {canReveal && item.deliveryPayload && !item.deliveryPayload.purgedAt ? (
                  <details className="kd-accordion group rounded-lg border border-destructive/30 bg-destructive/[0.03] px-4 py-3">
                    <summary className="cursor-pointer text-label font-semibold text-destructive">
                      Buka data pesanan (SUPER_ADMIN)
                    </summary>
                    <div className="mt-3">
                      <AdminReveal itemId={item.id} action={adminRevealAction} />
                    </div>
                  </details>
                ) : null}
              </section>
            );
          })}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-8">
          <div className="kd-struk rounded-t-xl bg-card px-5 pt-5 shadow-kartu">
            <h2 className="text-label font-semibold">Ringkasan</h2>
            <DetailList
              className="mt-3 sm:grid-cols-[auto_1fr]"
              items={[
                [
                  "Pelanggan",
                  <span key="e" className="break-all">
                    {order.user.email}
                  </span>,
                ],
                ["Dibuat", formatDateTimeWib(order.createdAt)],
                ["Dibayar", order.paymentMethod === "DIRECT_QRIS" ? "QRIS langsung" : "Saldo"],
                order.discountAmount > 0n
                  ? [
                      "Diskon level",
                      `${order.loyaltyLevel ?? ""} −${formatRupiah(order.discountAmount)}`.trim(),
                    ]
                  : null,
                order.invoice
                  ? [
                      "Invoice",
                      <span key="i" className="font-mono">
                        {order.invoice.invoiceNumber}
                      </span>,
                    ]
                  : null,
              ]}
            />
            <div className="mt-4 flex items-baseline justify-between border-t border-dashed border-garis pt-3">
              <span className="text-caption text-muted-foreground">Total</span>
              <span className="text-h3 font-bold tabular-nums">{formatRupiah(order.totalAmount)}</span>
            </div>
          </div>
          <section className="rounded-xl border border-garis bg-card p-5">
            <h2 className="text-label font-semibold">Riwayat status</h2>
            <ol className="mt-3 flex flex-col">
              {order.statusHistory.map((h, i) => (
                <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative z-10 mt-1 size-2.5 shrink-0 rounded-full ring-4 ring-card",
                      i === order.statusHistory.length - 1 ? "bg-kunyit" : "bg-hijau-kedai",
                    )}
                  />
                  {i < order.statusHistory.length - 1 ? (
                    <span aria-hidden="true" className="absolute top-3 bottom-0 left-[4.5px] w-px bg-garis" />
                  ) : null}
                  <span className="min-w-0">
                    <span className="block text-label font-medium">
                      {ORDER_STATUS_LABEL[h.toStatus].label}
                    </span>
                    <span className="block text-caption text-muted-foreground">
                      {formatDateTimeWib(h.createdAt)}
                    </span>
                    {h.note ? (
                      <span className="block text-caption text-muted-foreground">{h.note}</span>
                    ) : null}
                  </span>
                </li>
              ))}
              {order.statusHistory.length === 0 ? (
                <li className="text-caption text-muted-foreground">Belum ada perubahan status.</li>
              ) : null}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

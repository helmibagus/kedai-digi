import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { AdminReveal } from "@/components/orders/admin-reveal";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { getAdminOrder } from "@/server/orders/queries";
import { ORDER_STATUS_LABEL } from "@/server/orders/rules";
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
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/admin/pesanan" className="text-caption text-muted-foreground hover:underline">
          ← Pesanan
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-mono text-h2">{order.orderNumber}</h1>
          <OrderStatusBadge status={order.status} className="text-label" />
        </div>
        <p className="text-caption text-muted-foreground">
          {order.user.email} · {formatDateTimeWib(order.createdAt)} · {formatRupiah(order.totalAmount)} ·
          saldo
          {order.invoice ? ` · ${order.invoice.invoiceNumber}` : ""}
        </p>
      </div>
      {msg ? <Alert variant={msg.tone}>{msg.text}</Alert> : null}

      {order.items.map((item) => {
        const so = item.supplierOrders[0];
        const refunded = item.refunds
          .filter((r) => r.status === "COMPLETED")
          .reduce((s, r) => s + r.amount, 0n);
        const pendingRefunds = item.refunds.filter((r) => r.status === "PENDING_APPROVAL");
        const pendingTotal = pendingRefunds.reduce((s, r) => s + r.amount, 0n);
        const value = item.unitPrice * BigInt(item.quantity);
        return (
          <section key={item.id} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-label">{presentName(item.productName).title}</p>
                <p className="text-caption text-muted-foreground">
                  {item.quantity} × {formatRupiah(item.unitPrice)} · modal {formatRupiah(item.supplierCost)} ·
                  margin {formatRupiah(value - item.supplierCost)}
                </p>
              </div>
              <span className="text-label">{ORDER_STATUS_LABEL[item.status].label}</span>
            </div>

            <dl className="grid gap-1 text-caption sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">Supplier</dt>
              <dd>
                {so ? `${so.supplier.name} · status ${so.status} · percobaan kirim ${so.attempts}` : "—"}
              </dd>
              <dt className="text-muted-foreground">Nomor pesanan supplier</dt>
              <dd className="font-mono">{so?.externalOrderId ?? "—"}</dd>
              <dt className="text-muted-foreground">Respons terakhir</dt>
              <dd className="font-mono break-all">
                {so?.lastResponse ? JSON.stringify(so.lastResponse) : "—"}
              </dd>
              <dt className="text-muted-foreground">Dicek terakhir</dt>
              <dd>{so?.lastCheckedAt ? formatDateTimeWib(so.lastCheckedAt) : "—"}</dd>
              <dt className="text-muted-foreground">Data pesanan</dt>
              <dd>
                {item.deliveryPayload
                  ? `${item.deliveryPayload.maskedHint ?? "ada"} · dibuka ${item.deliveryPayload._count.accessLogs}×`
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
              <div className="grid gap-4 rounded-md border border-warning/40 bg-warning-surface/40 p-4 lg:grid-cols-2">
                <p className="text-body lg:col-span-2">
                  Status tidak pasti. Buka dashboard HStockPlus → riwayat pesanan sekitar{" "}
                  {formatDateTimeWib(order.createdAt)}, cari pesanan {item.quantity} item untuk produk ini.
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
                className="flex flex-col gap-3 rounded-md border border-warning/40 bg-warning-surface/40 p-4"
              >
                <p className="text-body">
                  Pengajuan refund <span className="font-semibold">{formatRupiah(r.amount)}</span> oleh{" "}
                  {r.requestedBy?.email ?? "staf"} · {formatDateTimeWib(r.createdAt)}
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
              <details className="rounded-md border border-border p-3">
                <summary className="cursor-pointer text-label">
                  Ajukan refund (maks. {formatRupiah(value - refunded - pendingTotal)})
                </summary>
                <form action={requestRefundAction} className="mt-3 flex flex-col gap-2">
                  <input type="hidden" name="itemId" value={item.id} />
                  <input type="hidden" name="requestKey" value={randomUUID()} />
                  <Input name="amount" inputMode="numeric" placeholder="Nominal" required className="w-44" />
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

            {canRefund && item.status !== "UNKNOWN" && item.status !== "PROCESSING" && refunded < value ? (
              <details className="rounded-md border border-border p-3">
                <summary className="cursor-pointer text-label">
                  Refund manual (maks. {formatRupiah(value - refunded)})
                </summary>
                <form action={manualRefundAction} className="mt-3 flex flex-col gap-2">
                  <input type="hidden" name="itemId" value={item.id} />
                  <input type="hidden" name="requestKey" value={randomUUID()} />
                  <Input name="amount" inputMode="numeric" placeholder="Nominal" required className="w-44" />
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
              <details className="rounded-md border border-destructive/40 p-3">
                <summary className="cursor-pointer text-label text-destructive">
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

      <section className="flex flex-col gap-2">
        <h2 className="text-h3">Riwayat status</h2>
        <ol className="flex flex-col gap-1.5 border-l-2 border-border pl-4 text-body">
          {order.statusHistory.map((h, i) => (
            <li key={i}>
              <span className="text-label">{ORDER_STATUS_LABEL[h.toStatus].label}</span>{" "}
              <span className="text-caption text-muted-foreground">{formatDateTimeWib(h.createdAt)}</span>
              {h.note ? <p className="text-caption text-muted-foreground">{h.note}</p> : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

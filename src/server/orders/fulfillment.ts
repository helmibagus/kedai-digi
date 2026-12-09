import "server-only";
import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { encryptSecret } from "@/server/crypto";
import { db } from "@/server/db";
import { sendEmail } from "@/server/email/send";
import { formatRupiah } from "@/shared/format";
import { getLogger } from "@/server/observability/logger";
import { sendAdminAlert } from "@/server/ops/alerts";
import { getSupplierAdapterByCode } from "@/server/supplier/registry";
import { SupplierError, type SupplierOrderStatus } from "@/server/supplier/types";
import { refundOrderItemToWallet } from "@/server/wallet/operations";
import { aggregateOrderStatus, decideOutcome, isFinal, maskedHintFor, type ItemOutcome } from "./rules";

const log = getLogger({ module: "fulfillment" });

/** SupplierOrder yang terkirim tapi tanpa hasil selama ini dianggap tidak diketahui. */
const SENDING_STALE_MS = 5 * 60_000;
/** Jarak minimum antar-cek status supplier untuk satu item. */
const MIN_CHECK_INTERVAL_MS = 8_000;

export type DeliveryData = {
  v: 1;
  accounts: string[];
  files: Array<{ id: string; name: string; size: number | null }>;
};

export const deliveryContext = (orderItemId: string) => `delivery:${orderItemId}`;

export const refundKey = {
  failed: (itemId: string) => `order-item:${itemId}:failed`,
  partial: (itemId: string) => `order-item:${itemId}:partial`,
};

type Notice = { userId: string; orderNumber: string; status: OrderStatus; refunded: bigint } | null;

/**
 * Kirim pesanan ke supplier TEPAT SEKALI. SupplierOrder QUEUED diklaim jadi SENDING
 * (update bersyarat) sebelum request, jadi dua proses tidak pernah mengirim pesanan yang
 * sama. Hasil:
 * - diterima → simpan nomor pesanan supplier (status lanjut lewat sync).
 * - ditolak pasti (stok habis, saldo supplier kurang, dll.) → FAILED + refund penuh.
 * - tidak pasti (timeout/putus) → UNKNOWN, TANPA refund sampai admin merekonsiliasi (PRD 23).
 */
export async function submitSupplierOrder(
  supplierOrderId: string,
): Promise<"sent" | "failed" | "unknown" | "skipped"> {
  const claimed = await db.supplierOrder.updateMany({
    where: { id: supplierOrderId, status: "QUEUED" },
    data: { status: "SENDING", attempts: { increment: 1 }, lastCheckedAt: new Date() },
  });
  if (claimed.count === 0) return "skipped";

  const so = await db.supplierOrder.findUniqueOrThrow({
    where: { id: supplierOrderId },
    select: {
      orderItemId: true,
      supplier: { select: { code: true } },
      orderItem: { select: { quantity: true, supplierProduct: { select: { externalId: true } } } },
    },
  });
  const adapter = getSupplierAdapterByCode(so.supplier.code);
  const externalId = so.orderItem.supplierProduct?.externalId;

  try {
    if (!adapter?.placeOrder || !externalId)
      throw new SupplierError("supplier tidak tersedia", { retryable: false });
    const placed = await adapter.placeOrder({ externalId, quantity: so.orderItem.quantity });
    await db.$transaction([
      db.supplierOrder.update({
        where: { id: supplierOrderId },
        data: {
          externalOrderId: placed.externalOrderId,
          status: "Pending",
          lastResponse: { charge: placed.charge },
          lastCheckedAt: null,
        },
      }),
      db.orderItem.update({
        where: { id: so.orderItemId },
        data: { supplierOrderId: placed.externalOrderId, supplierStatus: "Pending" },
      }),
    ]);
    return "sent";
  } catch (error) {
    const unknown = error instanceof SupplierError && error.options.code === "UNKNOWN_OUTCOME";
    const message = error instanceof Error ? error.message.slice(0, 300) : "error";
    log.warn({ supplierOrderId, unknown, message }, "pengiriman pesanan ke supplier tidak berhasil");
    const notice = await db.$transaction(async (tx) => {
      await tx.supplierOrder.update({
        where: { id: supplierOrderId },
        data: { status: unknown ? "UNKNOWN" : "REJECTED", lastResponse: { error: message } },
      });
      return unknown
        ? applyOutcome(
            tx,
            so.orderItemId,
            { kind: "unknown", reason: `Hasil pengiriman tidak pasti: ${message}` },
            null,
          )
        : applyOutcome(tx, so.orderItemId, { kind: "failed", refundUnits: so.orderItem.quantity }, null, {
            note: `Ditolak supplier: ${message}`,
          });
    });
    await notify(notice);
    if (unknown) {
      await sendAdminAlert({
        kind: "order_unknown",
        title: "Pesanan berstatus tidak pasti",
        lines: [
          "Pengiriman pesanan ke supplier terputus sehingga hasilnya tidak diketahui.",
          "Cek dashboard supplier sebelum menghubungkan nomor pesanan atau merefund. Jangan memesan ulang.",
        ],
        dedupeKey: `order-unknown:${so.orderItemId}`,
        ctaPath: "/admin/pesanan?filter=UNKNOWN",
      });
    } else if (/balance|saldo|fund/i.test(message)) {
      await sendAdminAlert({
        kind: "supplier_rejected",
        title: "Supplier menolak pesanan karena saldo",
        lines: [
          `Pesan supplier: ${message}`,
          "Pesanan sudah direfund otomatis. Isi saldo supplier agar penjualan berjalan.",
        ],
        dedupeKey: "supplier-rejected-balance",
        dedupeHours: 1,
      });
    }
    return unknown ? "unknown" : "failed";
  }
}

/**
 * Ambil status terbaru dari supplier lalu terapkan. Aman dipanggil bersamaan (halaman
 * pesanan, admin, cron): cek dibatasi per item dan penerapan memakai kunci baris.
 */
export async function syncOrderItem(
  orderItemId: string,
  opts: { force?: boolean } = {},
): Promise<"updated" | "waiting" | "skipped" | "error"> {
  const now = new Date();
  const so = await db.supplierOrder.findFirst({
    where: { orderItemId, externalOrderId: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { id: true, externalOrderId: true, supplier: { select: { code: true } }, lastCheckedAt: true },
  });
  if (!so?.externalOrderId) return "skipped";
  // Klaim jendela cek (atomik) supaya polling paralel tidak membanjiri supplier.
  const claim = await db.supplierOrder.updateMany({
    where: {
      id: so.id,
      ...(opts.force
        ? {}
        : {
            OR: [
              { lastCheckedAt: null },
              { lastCheckedAt: { lt: new Date(now.getTime() - MIN_CHECK_INTERVAL_MS) } },
            ],
          }),
    },
    data: { lastCheckedAt: now },
  });
  if (claim.count === 0) return "skipped";

  const adapter = getSupplierAdapterByCode(so.supplier.code);
  if (!adapter?.getOrderStatus) return "skipped";
  let status: SupplierOrderStatus;
  try {
    status = await adapter.getOrderStatus(so.externalOrderId);
  } catch (error) {
    log.warn({ err: error, orderItemId }, "cek status supplier gagal");
    return "error";
  }

  const item = await db.orderItem.findUniqueOrThrow({
    where: { id: orderItemId },
    select: { quantity: true },
  });
  const outcome = decideOutcome(item.quantity, status);
  const notice = await db.$transaction(async (tx) => {
    await tx.supplierOrder.update({
      where: { id: so.id },
      data: {
        status: status.rawStatus,
        // Tanpa isi akun/file: hanya ringkasan (PRD 6.6).
        lastResponse: {
          status: status.rawStatus,
          remains: status.remains,
          accounts: status.accounts.length,
          files: status.files.length,
        },
      },
    });
    await tx.orderItem.update({ where: { id: orderItemId }, data: { supplierStatus: status.rawStatus } });
    if (outcome.kind === "wait") return null;
    return applyOutcome(tx, orderItemId, outcome, status);
  });
  await notify(notice);
  return outcome.kind === "wait" ? "waiting" : "updated";
}

/**
 * Terapkan hasil akhir sebuah item (dalam transaksi pemanggil): simpan data terenkripsi,
 * refund otomatis yang sesuai (idempoten per referenceKey), status item & pesanan,
 * riwayat, dan jumlah terjual. Hanya item PROCESSING (atau UNKNOWN saat admin
 * memutuskan) yang diubah.
 */
export async function applyOutcome(
  tx: Prisma.TransactionClient,
  orderItemId: string,
  outcome: Exclude<ItemOutcome, { kind: "wait" }>,
  status: SupplierOrderStatus | null,
  opts: { actorId?: string | null; note?: string; allowFromUnknown?: boolean } = {},
): Promise<Notice> {
  const rows = await tx.$queryRaw<Array<{ status: string }>>`
    SELECT "status"::text AS "status" FROM "OrderItem" WHERE "id" = ${orderItemId}::uuid FOR UPDATE`;
  const current = rows[0]?.status as OrderStatus | undefined;
  if (!current) throw new Error("Item pesanan tidak ditemukan");
  if (current !== "PROCESSING" && !(opts.allowFromUnknown && current === "UNKNOWN")) return null;

  const item = await tx.orderItem.findUniqueOrThrow({
    where: { id: orderItemId },
    select: {
      quantity: true,
      unitPrice: true,
      productId: true,
      orderId: true,
      product: { select: { deliveryType: true } },
      deliveryPayload: { select: { id: true } },
      order: { select: { orderNumber: true, userId: true, status: true } },
    },
  });

  // 1) Data pesanan → terenkripsi (AES-256-GCM, konteks per item).
  if (status && (status.accounts.length || status.files.length) && !item.deliveryPayload) {
    const data: DeliveryData = { v: 1, accounts: status.accounts, files: status.files };
    const { envelope, keyVersion } = encryptSecret(JSON.stringify(data), deliveryContext(orderItemId));
    await tx.deliveryPayload.create({
      data: {
        orderItemId,
        deliveryType: item.product.deliveryType,
        ciphertext: envelope,
        keyVersion,
        maskedHint: maskedHintFor(status.accounts.length, status.files.length),
      },
    });
  }

  // 2) Refund otomatis.
  let refunded = 0n;
  if (outcome.kind === "failed" || outcome.kind === "partial") {
    const amount = item.unitPrice * BigInt(outcome.refundUnits);
    if (amount > 0n) {
      const r = await refundOrderItemToWallet(
        {
          orderItemId,
          amount,
          type: "AUTO",
          reason:
            outcome.kind === "failed"
              ? `Pesanan ${item.order.orderNumber} gagal diproses`
              : `Pesanan ${item.order.orderNumber}: ${outcome.refundUnits} item tidak terproses`,
          referenceKey:
            outcome.kind === "failed" ? refundKey.failed(orderItemId) : refundKey.partial(orderItemId),
          approvedById: opts.actorId ?? null,
        },
        tx,
      );
      if (r.applied) refunded = amount;
    }
  }

  // 3) Status item.
  const itemStatus: OrderStatus =
    outcome.kind === "completed"
      ? "COMPLETED"
      : outcome.kind === "partial"
        ? "PARTIAL"
        : outcome.kind === "failed"
          ? "FAILED"
          : "UNKNOWN";
  await tx.orderItem.update({
    where: { id: orderItemId },
    data: {
      status: itemStatus,
      ...(outcome.kind === "partial" ? { remains: outcome.refundUnits } : {}),
      ...(outcome.kind === "completed" ? { remains: 0 } : {}),
    },
  });
  const delivered = outcome.kind === "completed" || outcome.kind === "partial" ? outcome.delivered : 0;
  if (delivered > 0) {
    await tx.product.update({
      where: { id: item.productId },
      data: { soldCount: { increment: Math.min(delivered, item.quantity) } },
    });
  }

  // 4) Status pesanan.
  const siblings = await tx.orderItem.findMany({
    where: { orderId: item.orderId },
    select: { status: true },
  });
  const next = aggregateOrderStatus(siblings.map((s) => s.status));
  if (next !== item.order.status) {
    await tx.order.update({
      where: { id: item.orderId },
      data: { status: next, ...(isFinal(next) ? { completedAt: new Date() } : {}) },
    });
    await tx.orderStatusHistory.create({
      data: {
        orderId: item.orderId,
        fromStatus: item.order.status,
        toStatus: next,
        actorId: opts.actorId ?? null,
        note: (
          opts.note ??
          (outcome.kind === "unknown"
            ? outcome.reason
            : refunded > 0n
              ? `Refund ${formatRupiah(refunded)} ke saldo`
              : undefined)
        )?.slice(0, 500),
      },
    });
  }
  return next !== item.order.status && next !== "UNKNOWN" && next !== "PROCESSING"
    ? { userId: item.order.userId, orderNumber: item.order.orderNumber, status: next, refunded }
    : null;
}

/** Email ringkas berisi link saja; tidak pernah berisi data akun (PRD 6.6). */
async function notify(n: Notice) {
  if (!n) return;
  const user = await db.user.findUnique({ where: { id: n.userId }, select: { email: true } });
  if (!user) return;
  const path = `/dashboard/pesanan/${n.orderNumber}`;
  const lines =
    n.status === "COMPLETED"
      ? [
          "Pesanan kamu sudah selesai. Data pesanan bisa dilihat di halaman pesanan.",
          "Periksa data segera setelah kamu terima.",
        ]
      : n.status === "PARTIAL"
        ? [
            "Sebagian pesanan kamu berhasil diproses.",
            `${formatRupiah(n.refunded)} untuk item yang tidak terproses sudah dikembalikan ke saldo.`,
          ]
        : [
            `Pesanan tidak bisa diproses oleh penyedia. ${formatRupiah(n.refunded)} sudah dikembalikan ke saldo kamu.`,
          ];
  await sendEmail({
    to: user.email,
    template: "notification",
    props: {
      title:
        n.status === "COMPLETED"
          ? `Pesanan ${n.orderNumber} selesai`
          : n.status === "PARTIAL"
            ? `Pesanan ${n.orderNumber} selesai sebagian`
            : `Pesanan ${n.orderNumber} gagal, dana dikembalikan`,
      lines,
      ctaLabel: "Lihat pesanan",
      ctaPath: path,
    },
  });
}

/**
 * Setelah checkout: kirim ke supplier lalu cek status beberapa kali (produk pengiriman
 * otomatis biasanya selesai dalam hitungan detik). Sisanya diteruskan oleh polling halaman
 * pesanan dan cron.
 */
export async function processNewOrder(supplierOrderId: string, opts: { waitMs?: number } = {}) {
  const sent = await submitSupplierOrder(supplierOrderId);
  if (sent !== "sent") return sent;
  const so = await db.supplierOrder.findUniqueOrThrow({
    where: { id: supplierOrderId },
    select: { orderItemId: true },
  });
  const deadline = Date.now() + (opts.waitMs ?? 6_000);
  for (let i = 0; Date.now() < deadline; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 2_000));
    const r = await syncOrderItem(so.orderItemId, { force: true });
    if (r === "updated") return "sent";
  }
  return "sent";
}

/**
 * Jaring pengaman terjadwal:
 * - SupplierOrder QUEUED yang belum terkirim (proses checkout terputus) → kirim.
 * - SENDING yang macet → UNKNOWN (mungkin sudah sampai di supplier; jangan kirim ulang).
 * - Item PROCESSING → cek status.
 */
export async function syncOpenOrders(opts: { timeBudgetMs?: number } = {}) {
  const deadline = Date.now() + (opts.timeBudgetMs ?? 40_000);
  const result = { submitted: 0, stale: 0, checked: 0, updated: 0 };

  const queued = await db.supplierOrder.findMany({
    where: { status: "QUEUED", createdAt: { lt: new Date(Date.now() - 60_000) } },
    select: { id: true },
    take: 20,
  });
  for (const q of queued) {
    if (Date.now() > deadline) break;
    await submitSupplierOrder(q.id);
    result.submitted++;
  }

  const stale = await db.supplierOrder.findMany({
    where: { status: "SENDING", lastCheckedAt: { lt: new Date(Date.now() - SENDING_STALE_MS) } },
    select: { id: true, orderItemId: true },
    take: 50,
  });
  for (const s of stale) {
    await db.$transaction(async (tx) => {
      const n = await tx.supplierOrder.updateMany({
        where: { id: s.id, status: "SENDING" },
        data: { status: "UNKNOWN" },
      });
      if (n.count)
        await applyOutcome(
          tx,
          s.orderItemId,
          { kind: "unknown", reason: "Pengiriman ke supplier terputus" },
          null,
        );
    });
    result.stale++;
  }

  const open = await db.orderItem.findMany({
    where: { status: "PROCESSING", supplierOrderId: { not: null } },
    orderBy: { updatedAt: "asc" },
    select: { id: true },
    take: 100,
  });
  for (const item of open) {
    if (Date.now() > deadline) break;
    const r = await syncOrderItem(item.id);
    result.checked++;
    if (r === "updated") result.updated++;
  }
  return { ...result, itemCount: result.submitted + result.checked + result.stale };
}

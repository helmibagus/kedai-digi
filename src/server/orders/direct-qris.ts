import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { getLogger } from "@/server/observability/logger";
import { cancelDeposit, createDeposit } from "@/server/payment/deposits";
import { getPaymentConfig } from "@/server/wallet/config";
import { InsufficientBalanceError, postToWallet, WalletFrozenError } from "@/server/wallet/ledger";
import { prepareOrder, type PrepareProblem } from "./checkout";
import { processNewOrder } from "./fulfillment";
import { invoiceNumberFor, newOrderNumber } from "./rules";

const log = getLogger({ module: "direct-qris" });

/**
 * Checkout dengan QRIS langsung (tanpa isi saldo dulu).
 *
 * Pembayaran memakai jalur deposit yang sama (tagihan QRIS, webhook terverifikasi, antrean
 * review, kedaluwarsa), tetapi terikat ke satu pesanan:
 * 1. Pesanan dibuat PENDING_PAYMENT dengan harga terkunci + tagihan QRIS sebesar totalnya.
 * 2. Webhook "paid" → deposit dikreditkan ke saldo → `settleDirectOrder` langsung memotong
 *    saldo untuk pesanan itu dalam satu transaksi, lalu pesanan dikirim ke supplier.
 * 3. Tidak dibayar / dibatalkan → pesanan CANCELLED.
 *
 * Buku saldo tetap seimbang (setiap potongan punya deposit), dan bila pesanan tidak bisa
 * diproses setelah dibayar, uangnya tetap aman sebagai saldo seperti refund biasa.
 */
export type DirectQrisResult =
  | { ok: true; orderNumber: string; reused: boolean }
  | { ok: false; code: PrepareProblem | "qris_amount" | "qris_failed"; message?: string };

export async function createDirectQrisOrder(input: {
  userId: string;
  customerName: string;
  slug: string;
  quantity: number;
  expectedUnitPrice: bigint;
  expectedPaidUnitPrice?: bigint;
  idempotencyKey: string;
  requestId?: string;
}): Promise<DirectQrisResult> {
  const existing = await db.order.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: { orderNumber: true, userId: true },
  });
  if (existing?.userId === input.userId) return { ok: true, orderNumber: existing.orderNumber, reused: true };
  if (existing) return { ok: false, code: "unavailable" };

  const prepared = await prepareOrder(input);
  if (typeof prepared === "string") return { ok: false, code: prepared };
  const { quote, price, total, discount } = prepared;

  const config = await getPaymentConfig();
  if (!qrisAllowedFor(total, config)) return { ok: false, code: "qris_amount" };

  const orderNumber = newOrderNumber();
  const dep = await createDeposit({
    userId: input.userId,
    amount: total,
    customerName: input.customerName,
    requestId: input.requestId,
    reuse: false,
    returnPath: `/dashboard/pesanan/${orderNumber}`,
  });
  if (!dep.ok) return { ok: false, code: "qris_failed", message: dep.message };
  const deposit = await db.deposit.findUniqueOrThrow({
    where: { id: dep.depositId },
    select: { paymentId: true, expiresAt: true },
  });

  try {
    await db.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber,
          userId: input.userId,
          status: "PENDING_PAYMENT",
          paymentMethod: "DIRECT_QRIS",
          paymentId: deposit.paymentId,
          totalAmount: total,
          loyaltyLevel: price.level,
          discountAmount: discount,
          idempotencyKey: input.idempotencyKey,
          expiresAt: deposit.expiresAt,
        },
      });
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId: quote.productId,
          supplierProductId: quote.supplierProductId,
          productName: quote.name.slice(0, 200),
          quantity: prepared.quantity,
          unitPrice: price.unitPrice,
          listUnitPrice: discount > 0n ? quote.unitPrice : null,
          supplierCost: quote.costIdr * BigInt(prepared.quantity),
          status: "PENDING_PAYMENT",
        },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          toStatus: "PENDING_PAYMENT",
          note: "Menunggu pembayaran QRIS",
          actorId: input.userId,
        },
      });
    });
    return { ok: true, orderNumber, reused: false };
  } catch (error) {
    // Pesanan tidak jadi dibuat → tagihan QRIS-nya dibatalkan agar tidak dibayar sia-sia.
    await cancelDeposit(dep.depositId, input.userId).catch(() => {});
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const again = await db.order.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (again?.userId === input.userId) return { ok: true, orderNumber: again.orderNumber, reused: true };
    }
    throw error;
  }
}

/** QRIS langsung hanya untuk total di dalam batas nominal deposit. */
export function qrisAllowedFor(
  total: bigint,
  config: { qrisEnabled: boolean; minDeposit: bigint; maxDeposit: bigint },
): boolean {
  return config.qrisEnabled && total >= config.minDeposit && total <= config.maxDeposit;
}

export type SettleResult = "no_order" | "already_settled" | "settled" | "cancelled_insufficient" | "cancelled_frozen";

/**
 * Dipanggil setelah deposit pesanan QRIS dikreditkan. Memotong saldo untuk pesanan dan
 * mengantrekannya ke supplier dalam SATU transaksi (kunci baris pesanan → tidak dobel
 * walau webhook datang dua kali). Bila saldo tidak cukup / dibekukan, pesanan dibatalkan
 * dan uang tetap menjadi saldo.
 */
export async function settleDirectOrder(paymentId: string): Promise<SettleResult> {
  const order = await db.order.findFirst({
    where: { paymentId, paymentMethod: "DIRECT_QRIS" },
    select: { id: true },
  });
  if (!order) return "no_order";

  let result: SettleResult;
  let supplierOrderId: string | null = null;
  try {
    const out = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text AS "status" FROM "Order" WHERE "id" = ${order.id}::uuid FOR UPDATE`;
      if (rows[0]?.status !== "PENDING_PAYMENT") return { result: "already_settled" as const, so: null };
      const o = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        select: {
          orderNumber: true,
          userId: true,
          totalAmount: true,
          discountAmount: true,
          items: {
            select: {
              id: true,
              unitPrice: true,
              listUnitPrice: true,
              quantity: true,
              supplierProduct: { select: { supplierId: true } },
            },
          },
        },
      });
      await postToWallet(tx, {
        userId: o.userId,
        type: "PURCHASE",
        direction: "DEBIT",
        amount: o.totalAmount,
        referenceType: "Order",
        referenceId: order.id,
        note: `Pembelian ${o.orderNumber} (QRIS langsung)`,
      });
      await tx.order.update({ where: { id: order.id }, data: { status: "PROCESSING" } });
      let so: string | null = null;
      for (const item of o.items) {
        await tx.orderItem.update({ where: { id: item.id }, data: { status: "PROCESSING" } });
        if (item.supplierProduct) {
          const created = await tx.supplierOrder.create({
            data: { supplierId: item.supplierProduct.supplierId, orderItemId: item.id, status: "QUEUED" },
          });
          so ??= created.id;
        }
      }
      const subtotal = o.items.reduce((n, i) => n + (i.listUnitPrice ?? i.unitPrice) * BigInt(i.quantity), 0n);
      await tx.invoice.create({
        data: {
          invoiceNumber: invoiceNumberFor(o.orderNumber),
          orderId: order.id,
          subtotal,
          discountAmount: o.discountAmount,
          total: o.totalAmount,
        },
      });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, fromStatus: "PENDING_PAYMENT", toStatus: "PROCESSING", note: "Dibayar langsung via QRIS" },
      });
      return { result: "settled" as const, so };
    });
    result = out.result;
    supplierOrderId = out.so;
  } catch (error) {
    if (!(error instanceof InsufficientBalanceError) && !(error instanceof WalletFrozenError)) throw error;
    const frozen = error instanceof WalletFrozenError;
    await db.$transaction(async (tx) => {
      const n = await tx.order.updateMany({
        where: { id: order.id, status: "PENDING_PAYMENT" },
        data: { status: "CANCELLED" },
      });
      if (!n.count) return;
      await tx.orderItem.updateMany({ where: { orderId: order.id }, data: { status: "CANCELLED" } });
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatus: "PENDING_PAYMENT",
          toStatus: "CANCELLED",
          note: frozen
            ? "Pembayaran masuk sebagai saldo; akun sedang ditinjau sehingga pesanan tidak diproses"
            : "Pembayaran masuk sebagai saldo, tetapi saldo sudah terpakai sehingga pesanan tidak diproses",
        },
      });
    });
    log.warn({ orderId: order.id, frozen }, "pesanan QRIS dibatalkan setelah dibayar; dana tetap di saldo");
    return frozen ? "cancelled_frozen" : "cancelled_insufficient";
  }

  if (supplierOrderId) {
    // Kirim ke supplier lalu tunggu sebentar (maks. 5 detik, masih jauh di bawah batas waktu
    // webhook gateway) agar produk otomatis langsung selesai begitu pembayaran masuk. Sisanya
    // diteruskan halaman pesanan & cron.
    await processNewOrder(supplierOrderId, { waitMs: 5_000 }).catch((error) =>
      log.error({ err: error, supplierOrderId }, "kirim ke supplier setelah QRIS gagal; cron akan mencoba lagi"),
    );
  }
  return result;
}

/** Pelanggan membatalkan pesanan QRIS yang belum dibayar. */
export async function cancelDirectOrder(orderNumber: string, userId: string): Promise<boolean> {
  const order = await db.order.findFirst({
    where: { orderNumber, userId, paymentMethod: "DIRECT_QRIS", status: "PENDING_PAYMENT" },
    select: { payment: { select: { deposit: { select: { id: true } } } } },
  });
  const depositId = order?.payment?.deposit?.id;
  if (!depositId) return false;
  return cancelDeposit(depositId, userId);
}

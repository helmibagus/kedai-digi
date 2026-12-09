import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";
import { refundOrderItemToWallet } from "@/server/wallet/operations";
import { applyOutcome, syncOrderItem } from "./fulfillment";
import { aggregateOrderStatus } from "./rules";

export class OrderAdminError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderAdminError";
  }
}

/**
 * Rekonsiliasi item UNKNOWN: admin menemukan pesanan di dashboard supplier lalu
 * menghubungkan nomornya. Item kembali PROCESSING dan statusnya diambil dari supplier.
 */
export async function linkSupplierOrder(input: {
  orderItemId: string;
  externalOrderId: string;
  actorId: string;
}) {
  const externalOrderId = input.externalOrderId.trim();
  if (!/^\d{1,20}$/.test(externalOrderId)) throw new OrderAdminError("Nomor pesanan supplier harus angka");
  try {
    await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text AS "status" FROM "OrderItem" WHERE "id" = ${input.orderItemId}::uuid FOR UPDATE`;
      if (rows[0]?.status !== "UNKNOWN")
        throw new OrderAdminError("Hanya item berstatus UNKNOWN yang bisa dihubungkan");
      const so = await tx.supplierOrder.findFirst({
        where: { orderItemId: input.orderItemId },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (!so) throw new OrderAdminError("Data pesanan supplier tidak ditemukan");
      await tx.supplierOrder.update({
        where: { id: so.id },
        data: { externalOrderId, status: "Pending", lastCheckedAt: null },
      });
      const item = await tx.orderItem.update({
        where: { id: input.orderItemId },
        data: { status: "PROCESSING", supplierOrderId: externalOrderId, supplierStatus: "Pending" },
        select: { orderId: true, order: { select: { status: true } } },
      });
      const siblings = await tx.orderItem.findMany({
        where: { orderId: item.orderId },
        select: { status: true },
      });
      const next = aggregateOrderStatus(siblings.map((s) => s.status));
      if (next !== item.order.status) {
        await tx.order.update({ where: { id: item.orderId }, data: { status: next } });
        await tx.orderStatusHistory.create({
          data: {
            orderId: item.orderId,
            fromStatus: item.order.status,
            toStatus: next,
            actorId: input.actorId,
            note: `Dihubungkan ke pesanan supplier #${externalOrderId}`,
          },
        });
      }
      await writeAuditLog({
        tx,
        actorId: input.actorId,
        action: "order.link_supplier",
        entityType: "OrderItem",
        entityId: input.orderItemId,
        after: { externalOrderId },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new OrderAdminError("Nomor pesanan supplier itu sudah dipakai pesanan lain");
    throw error;
  }
  await syncOrderItem(input.orderItemId, { force: true });
}

/** Rekonsiliasi item UNKNOWN: dipastikan tidak terbuat di supplier → gagal + refund penuh. */
export async function failUnknownItem(input: { orderItemId: string; actorId: string; note: string }) {
  await db.$transaction(async (tx) => {
    const item = await tx.orderItem.findUniqueOrThrow({
      where: { id: input.orderItemId },
      select: { status: true, quantity: true },
    });
    if (item.status !== "UNKNOWN")
      throw new OrderAdminError("Hanya item berstatus UNKNOWN yang bisa ditandai gagal");
    await tx.supplierOrder.updateMany({
      where: { orderItemId: input.orderItemId, status: { in: ["UNKNOWN", "SENDING"] } },
      data: { status: "NOT_CREATED" },
    });
    await applyOutcome(tx, input.orderItemId, { kind: "failed", refundUnits: item.quantity }, null, {
      actorId: input.actorId,
      note: `Dipastikan tidak terbuat di supplier: ${input.note}`,
      allowFromUnknown: true,
    });
    await writeAuditLog({
      tx,
      actorId: input.actorId,
      action: "order.fail_unknown",
      entityType: "OrderItem",
      entityId: input.orderItemId,
      reason: input.note,
    });
  });
}

/**
 * Refund manual (mis. produk bermasalah dan supplier mengembalikan dana). Total refund per
 * item tetap dibatasi nilai item; `requestKey` dari form mencegah kirim ganda.
 */
export async function manualRefund(input: {
  orderItemId: string;
  amount: bigint;
  reason: string;
  actorId: string;
  requestKey: string;
}) {
  return refundOrderItemToWallet({
    orderItemId: input.orderItemId,
    amount: input.amount,
    reason: input.reason,
    type: "MANUAL",
    referenceKey: `manual:${input.requestKey}`,
    approvedById: input.actorId,
  });
}

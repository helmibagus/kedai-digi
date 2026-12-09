import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { writeAuditLog } from "@/server/audit";
import { assertActorCan } from "@/server/auth/actor";
import { db } from "@/server/db";
import { postToWallet } from "@/server/wallet/ledger";
import { RefundError } from "@/server/wallet/operations";

/**
 * Pengajuan refund maker-checker (PRD 6.4 & 6.9): SUPPORT mengajukan, pemegang
 * `refund.process` (FINANCE/ADMIN/SUPER_ADMIN) menyetujui atau menolak. Pengajuan tidak
 * menyentuh saldo; uang baru bergerak saat disetujui, oleh orang yang berbeda.
 */

/** Sisa yang masih bisa direfund: nilai item − refund selesai − pengajuan yang masih terbuka. */
async function remainingFor(tx: Prisma.TransactionClient, orderItemId: string, excludeRefundId?: string) {
  const item = await tx.orderItem.findUniqueOrThrow({
    where: { id: orderItemId },
    select: { unitPrice: true, quantity: true, order: { select: { userId: true } } },
  });
  const used = await tx.refund.aggregate({
    where: {
      orderItemId,
      status: { in: ["COMPLETED", "PENDING_APPROVAL"] },
      ...(excludeRefundId ? { id: { not: excludeRefundId } } : {}),
    },
    _sum: { amount: true },
  });
  const total = item.unitPrice * BigInt(item.quantity);
  return { userId: item.order.userId, total, remaining: total - (used._sum.amount ?? 0n) };
}

async function lockItem(tx: Prisma.TransactionClient, orderItemId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "OrderItem" WHERE "id" = ${orderItemId}::uuid FOR UPDATE`;
  if (!rows.length) throw new RefundError("Item pesanan tidak ditemukan");
}

export async function requestRefund(input: {
  orderItemId: string;
  amount: bigint;
  reason: string;
  actorId: string;
  /** Dari form; mencegah pengajuan ganda saat tombol ditekan dua kali. */
  requestKey: string;
}) {
  if (input.amount <= 0n) throw new RefundError("Nominal refund harus lebih dari 0");
  return db.$transaction(async (tx) => {
    const referenceKey = `request:${input.requestKey}`;
    const existing = await tx.refund.findUnique({ where: { referenceKey } });
    if (existing) return { refund: existing, created: false as const };
    await assertActorCan(input.actorId, "refund.request", tx);
    await lockItem(tx, input.orderItemId);
    const { remaining } = await remainingFor(tx, input.orderItemId);
    if (input.amount > remaining) {
      throw new RefundError(
        `Nominal melebihi sisa yang bisa direfund (Rp${remaining > 0n ? remaining : 0n})`,
      );
    }
    const refund = await tx.refund.create({
      data: {
        orderItemId: input.orderItemId,
        amount: input.amount,
        reason: input.reason.slice(0, 500),
        type: "MANUAL",
        status: "PENDING_APPROVAL",
        referenceKey,
        requestedById: input.actorId,
      },
    });
    await writeAuditLog({
      tx,
      actorId: input.actorId,
      action: "refund.request",
      entityType: "Refund",
      entityId: refund.id,
      after: { orderItemId: input.orderItemId, amount: input.amount.toString() },
      reason: input.reason,
    });
    return { refund, created: true as const };
  });
}

async function lockPending(tx: Prisma.TransactionClient, refundId: string, deciderId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Refund" WHERE "id" = ${refundId}::uuid FOR UPDATE`;
  if (!rows.length) throw new RefundError("Pengajuan refund tidak ditemukan");
  const refund = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
  if (refund.status !== "PENDING_APPROVAL") throw new RefundError("Pengajuan ini sudah diputuskan");
  if (refund.requestedById === deciderId) {
    throw new RefundError("Penyetuju harus orang yang berbeda dari pengaju");
  }
  await assertActorCan(deciderId, "refund.process", tx);
  return refund;
}

export async function approveRefundRequest(refundId: string, approverId: string) {
  return db.$transaction(async (tx) => {
    const refund = await lockPending(tx, refundId, approverId);
    await lockItem(tx, refund.orderItemId);
    const { userId, remaining } = await remainingFor(tx, refund.orderItemId, refund.id);
    if (refund.amount > remaining) {
      throw new RefundError(
        `Nominal melebihi sisa yang bisa direfund (Rp${remaining > 0n ? remaining : 0n})`,
      );
    }
    const posted = await postToWallet(tx, {
      userId,
      type: "REFUND",
      direction: "CREDIT",
      amount: refund.amount,
      referenceType: "Refund",
      referenceId: refund.id,
      createdById: approverId,
      note: refund.reason,
    });
    const updated = await tx.refund.update({
      where: { id: refund.id },
      data: { status: "COMPLETED", approvedById: approverId, walletTransactionId: posted.transaction.id },
    });
    await writeAuditLog({
      tx,
      actorId: approverId,
      action: "wallet.refund",
      entityType: "Refund",
      entityId: refund.id,
      after: { orderItemId: refund.orderItemId, amount: refund.amount.toString(), type: "MANUAL" },
      reason: refund.reason,
    });
    return updated;
  });
}

export async function rejectRefundRequest(refundId: string, deciderId: string, note: string) {
  return db.$transaction(async (tx) => {
    const refund = await lockPending(tx, refundId, deciderId);
    const updated = await tx.refund.update({
      where: { id: refund.id },
      data: { status: "REJECTED", approvedById: deciderId },
    });
    await writeAuditLog({
      tx,
      actorId: deciderId,
      action: "refund.reject",
      entityType: "Refund",
      entityId: refund.id,
      reason: note.slice(0, 500),
    });
    return updated;
  });
}

export function countPendingRefunds() {
  return db.refund.count({ where: { status: "PENDING_APPROVAL" } });
}

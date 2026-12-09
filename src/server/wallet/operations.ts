import "server-only";
import type { Prisma, RefundType, TransactionDirection } from "@/generated/prisma/client";
import { writeAuditLog } from "@/server/audit";
import { assertActorCan } from "@/server/auth/actor";
import { db } from "@/server/db";
import { getLogger } from "@/server/observability/logger";
import { InsufficientBalanceError, lockWallet, postToWallet } from "./ledger";

const log = getLogger({ module: "wallet" });

// ─────────────────────────────────────────────────────────────
// Deposit (PRD 7.7 & 8)
// ─────────────────────────────────────────────────────────────

export type CreditDepositResult =
  | { status: "credited"; transactionId: string }
  | { status: "already_credited"; transactionId: string | null }
  | { status: "needs_review"; reason: string }
  | { status: "not_found" };

/**
 * Tandai deposit PAID dan kreditkan saldo tepat satu kali. Dipanggil oleh webhook atau
 * rekonsiliasi pembayaran (Phase 4) SETELAH pembayaran terverifikasi ke gateway.
 *
 * - Deposit PENDING/WAITING_PAYMENT → PAID + entri ledger DEPOSIT.
 * - Sudah PAID → tidak berubah (webhook ganda aman).
 * - EXPIRED/FAILED/CANCELLED → tidak dikreditkan otomatis; ditandai untuk review admin
 *   (PRD 7.7: webhook PAID setelah EXPIRED tidak boleh diabaikan).
 * - Nominal terbayar berbeda dari nominal deposit → REJECTED + review.
 */
export async function creditDeposit(
  depositId: string,
  opts: { paidAmount: bigint; actorId?: string | null },
): Promise<CreditDepositResult> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string; userId: string; amount: bigint; status: string }>>`
      SELECT "id", "userId", "amount", "status"::text AS "status" FROM "Deposit" WHERE "id" = ${depositId}::uuid FOR UPDATE`;
    const deposit = rows[0];
    if (!deposit) return { status: "not_found" };
    const amount = BigInt(deposit.amount);

    if (deposit.status === "PAID") {
      const existing = await tx.walletTransaction.findUnique({
        where: {
          type_referenceType_referenceId: {
            type: "DEPOSIT",
            referenceType: "Deposit",
            referenceId: depositId,
          },
        },
        select: { id: true },
      });
      return { status: "already_credited", transactionId: existing?.id ?? null };
    }
    if (deposit.status !== "PENDING" && deposit.status !== "WAITING_PAYMENT") {
      const reason = `Pembayaran diterima untuk deposit berstatus ${deposit.status}`;
      await tx.deposit.update({ where: { id: depositId }, data: { reviewFlag: true, reviewNote: reason } });
      return { status: "needs_review", reason };
    }
    if (opts.paidAmount !== amount) {
      const reason = `Nominal dibayar ${opts.paidAmount} berbeda dari nominal deposit ${amount}`;
      await tx.deposit.update({
        where: { id: depositId },
        data: { status: "REJECTED", reviewFlag: true, reviewNote: reason },
      });
      return { status: "needs_review", reason };
    }

    const posted = await postToWallet(tx, {
      userId: deposit.userId,
      type: "DEPOSIT",
      direction: "CREDIT",
      amount,
      referenceType: "Deposit",
      referenceId: depositId,
      createdById: opts.actorId ?? null,
      note: "Deposit",
    });
    await tx.deposit.update({ where: { id: depositId }, data: { status: "PAID", paidAt: new Date() } });
    return { status: "credited", transactionId: posted.transaction.id };
  });
}

/** Status deposit yang boleh dikreditkan manual setelah admin memverifikasi dana masuk. */
export const MANUAL_CREDIT_STATUSES = ["EXPIRED", "FAILED", "CANCELLED"] as const;

export class ManualCreditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ManualCreditError";
  }
}

/**
 * Admin mengkreditkan deposit yang dibayar tetapi tidak ter-webhook / telat (kedaluwarsa,
 * gagal, dibatalkan), setelah mencocokkan mutasi di aplikasi merchant. Nominal yang
 * dikreditkan SELALU nominal tagihan deposit; nominal berbeda harus lewat adjustment
 * (maker-checker). Satu kali saja (ledger idempoten per deposit) + AuditLog.
 */
export async function creditDepositManually(depositId: string, opts: { actorId: string; note: string }) {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{ id: string; userId: string; amount: bigint; status: string; paymentId: string | null }>
    >`
      SELECT "id", "userId", "amount", "status"::text AS "status", "paymentId"
      FROM "Deposit" WHERE "id" = ${depositId}::uuid FOR UPDATE`;
    const d = rows[0];
    if (!d) throw new ManualCreditError("Deposit tidak ditemukan");
    await assertActorCan(opts.actorId, "deposits.review", tx);
    if (!(MANUAL_CREDIT_STATUSES as readonly string[]).includes(d.status)) {
      throw new ManualCreditError(`Deposit berstatus ${d.status} tidak bisa dikreditkan manual`);
    }
    const amount = BigInt(d.amount);
    const posted = await postToWallet(tx, {
      userId: d.userId,
      type: "DEPOSIT",
      direction: "CREDIT",
      amount,
      referenceType: "Deposit",
      referenceId: d.id,
      createdById: opts.actorId,
      note: "Deposit (dikreditkan manual setelah verifikasi mutasi)",
    });
    const now = new Date();
    await tx.deposit.update({
      where: { id: d.id },
      data: {
        status: "PAID",
        paidAt: now,
        reviewFlag: false,
        reviewNote: `Dikreditkan manual: ${opts.note}`.slice(0, 1000),
      },
    });
    if (d.paymentId) {
      await tx.payment.updateMany({
        where: { id: d.paymentId, status: { not: "PAID" } },
        data: { status: "PAID", paidAt: now },
      });
      await tx.payment.update({ where: { id: d.paymentId }, data: { reviewFlag: false } });
    }
    await writeAuditLog({
      tx,
      actorId: opts.actorId,
      action: "deposit.credit_manual",
      entityType: "Deposit",
      entityId: d.id,
      before: { status: d.status },
      after: { status: "PAID", amount: amount.toString(), transactionId: posted.transaction.id },
      reason: opts.note,
    });
    return { transactionId: posted.transaction.id, amount };
  });
}

/**
 * Dana deposit ditarik kembali oleh gateway setelah PAID (chargeback/refund gateway).
 * Saldo dikurangi lewat DEPOSIT_REVERSAL. Bila saldo tidak cukup, saldo yang ada
 * dikurangi (tidak pernah negatif), wallet DIBEKUKAN, dan deposit ditandai untuk review
 * dengan catatan kekurangannya (PRD 7.7).
 */
export async function reverseDeposit(depositId: string, opts: { actorId?: string | null; reason: string }) {
  return db.$transaction(async (tx) => {
    const deposit = await tx.deposit.findUnique({ where: { id: depositId } });
    if (!deposit) throw new Error("Deposit tidak ditemukan");
    if (deposit.status === "REVERSED") return { status: "already_reversed" as const, shortfall: 0n };
    if (deposit.status !== "PAID") throw new Error(`Deposit berstatus ${deposit.status} tidak bisa dibalik`);

    const wallet = await lockWallet(tx, deposit.userId);
    const debit = wallet.balance < deposit.amount ? wallet.balance : deposit.amount;
    const shortfall = deposit.amount - debit;
    if (debit > 0n) {
      await postToWallet(tx, {
        userId: deposit.userId,
        type: "DEPOSIT_REVERSAL",
        direction: "DEBIT",
        amount: debit,
        referenceType: "Deposit",
        referenceId: depositId,
        createdById: opts.actorId ?? null,
        note: opts.reason,
        allowFrozen: true,
      });
    }
    const note =
      shortfall > 0n
        ? `Reversal ${deposit.amount}: saldo hanya ${debit}, kekurangan ${shortfall}. ${opts.reason}`
        : `Reversal ${deposit.amount}. ${opts.reason}`;
    await tx.deposit.update({
      where: { id: depositId },
      data: { status: "REVERSED", reviewFlag: shortfall > 0n, reviewNote: note.slice(0, 500) },
    });
    if (shortfall > 0n) {
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { status: "FROZEN", frozenReason: `Kekurangan reversal deposit Rp${shortfall}` },
      });
    }
    await writeAuditLog({
      tx,
      actorId: opts.actorId ?? null,
      action: "wallet.deposit.reverse",
      entityType: "Deposit",
      entityId: depositId,
      after: {
        amount: deposit.amount.toString(),
        debited: debit.toString(),
        shortfall: shortfall.toString(),
      },
      reason: opts.reason,
    });
    if (shortfall > 0n)
      log.warn({ depositId, shortfall: shortfall.toString() }, "reversal melebihi saldo, wallet dibekukan");
    return { status: "reversed" as const, shortfall };
  });
}

// ─────────────────────────────────────────────────────────────
// Adjustment saldo (maker-checker)
// ─────────────────────────────────────────────────────────────

export class AdjustmentError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "NOT_PENDING" | "SAME_PERSON" | "INSUFFICIENT" | "INVALID",
  ) {
    super(message);
    this.name = "AdjustmentError";
  }
}

export async function requestAdjustment(input: {
  userId: string;
  direction: TransactionDirection;
  amount: bigint;
  reason: string;
  requestedById: string;
}) {
  const reason = input.reason.trim();
  if (input.amount <= 0n || input.amount > 100_000_000n)
    throw new AdjustmentError("Nominal tidak valid", "INVALID");
  if (reason.length < 5) throw new AdjustmentError("Alasan minimal 5 karakter", "INVALID");
  return db.$transaction(async (tx) => {
    await assertActorCan(input.requestedById, "wallet.adjust.request", tx);
    const wallet = await lockWallet(tx, input.userId);
    const adjustment = await tx.walletAdjustment.create({
      data: {
        walletId: wallet.id,
        direction: input.direction,
        amount: input.amount,
        reason: reason.slice(0, 500),
        requestedById: input.requestedById,
      },
    });
    await writeAuditLog({
      tx,
      actorId: input.requestedById,
      action: "wallet.adjust.request",
      entityType: "WalletAdjustment",
      entityId: adjustment.id,
      after: { userId: input.userId, direction: input.direction, amount: input.amount.toString() },
      reason,
    });
    return adjustment;
  });
}

/** Setujui adjustment: orang berbeda dari pengaju; saldo berubah lewat entri ADJUSTMENT. */
export async function approveAdjustment(id: string, approverId: string, note?: string) {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "WalletAdjustment" WHERE "id" = ${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new AdjustmentError("Adjustment tidak ditemukan", "NOT_FOUND");
    const adj = await tx.walletAdjustment.findUniqueOrThrow({ where: { id }, include: { wallet: true } });
    if (adj.status !== "PENDING") throw new AdjustmentError("Adjustment sudah diputuskan", "NOT_PENDING");
    if (adj.requestedById === approverId) {
      throw new AdjustmentError("Penyetuju harus orang yang berbeda dari pengaju", "SAME_PERSON");
    }
    await assertActorCan(approverId, "wallet.adjust.approve", tx);
    let posted;
    try {
      posted = await postToWallet(tx, {
        userId: adj.wallet.userId,
        type: "ADJUSTMENT",
        direction: adj.direction,
        amount: adj.amount,
        referenceType: "WalletAdjustment",
        referenceId: adj.id,
        createdById: approverId,
        note: adj.reason,
        allowFrozen: true,
      });
    } catch (error) {
      if (error instanceof InsufficientBalanceError) {
        throw new AdjustmentError(
          `Saldo hanya Rp${error.balance}, tidak cukup untuk dikurangi`,
          "INSUFFICIENT",
        );
      }
      throw error;
    }
    const updated = await tx.walletAdjustment.update({
      where: { id },
      data: {
        status: "APPROVED",
        decidedById: approverId,
        decidedAt: new Date(),
        decisionNote: note?.trim().slice(0, 500) || null,
        walletTransactionId: posted.transaction.id,
      },
    });
    await writeAuditLog({
      tx,
      actorId: approverId,
      action: "wallet.adjust.approve",
      entityType: "WalletAdjustment",
      entityId: id,
      before: { balance: posted.transaction.balanceBefore.toString() },
      after: {
        balance: posted.transaction.balanceAfter.toString(),
        direction: adj.direction,
        amount: adj.amount.toString(),
      },
      reason: adj.reason,
    });
    return updated;
  });
}

export async function rejectAdjustment(id: string, deciderId: string, note: string) {
  return db.$transaction(async (tx) => {
    const adj = await tx.walletAdjustment.findUnique({ where: { id } });
    if (!adj) throw new AdjustmentError("Adjustment tidak ditemukan", "NOT_FOUND");
    await assertActorCan(deciderId, "wallet.adjust.approve", tx);
    if (adj.requestedById === deciderId) {
      throw new AdjustmentError(
        "Pengaju tidak bisa memutuskan permintaannya sendiri; gunakan Batalkan",
        "SAME_PERSON",
      );
    }
    const { count } = await tx.walletAdjustment.updateMany({
      where: { id, status: "PENDING" },
      data: {
        status: "REJECTED",
        decidedById: deciderId,
        decidedAt: new Date(),
        decisionNote: note.trim().slice(0, 500),
      },
    });
    if (!count) throw new AdjustmentError("Adjustment sudah diputuskan", "NOT_PENDING");
    await writeAuditLog({
      tx,
      actorId: deciderId,
      action: "wallet.adjust.reject",
      entityType: "WalletAdjustment",
      entityId: id,
      reason: note,
    });
  });
}

/** Pengaju membatalkan permintaannya sendiri selama belum diputuskan. */
export async function cancelAdjustment(id: string, requesterId: string) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.walletAdjustment.updateMany({
      where: { id, status: "PENDING", requestedById: requesterId },
      data: { status: "CANCELLED", decidedAt: new Date() },
    });
    if (!count) throw new AdjustmentError("Tidak bisa dibatalkan", "NOT_PENDING");
    await writeAuditLog({
      tx,
      actorId: requesterId,
      action: "wallet.adjust.cancel",
      entityType: "WalletAdjustment",
      entityId: id,
    });
  });
}

// ─────────────────────────────────────────────────────────────
// Status wallet
// ─────────────────────────────────────────────────────────────

export async function setWalletFrozen(userId: string, frozen: boolean, actorId: string, reason: string) {
  return db.$transaction(async (tx) => {
    const wallet = await lockWallet(tx, userId);
    await tx.wallet.update({
      where: { id: wallet.id },
      data: { status: frozen ? "FROZEN" : "ACTIVE", frozenReason: frozen ? reason.slice(0, 300) : null },
    });
    await writeAuditLog({
      tx,
      actorId,
      action: frozen ? "wallet.freeze" : "wallet.unfreeze",
      entityType: "Wallet",
      entityId: wallet.id,
      before: { status: wallet.status },
      after: { status: frozen ? "FROZEN" : "ACTIVE" },
      reason,
    });
  });
}

// ─────────────────────────────────────────────────────────────
// Refund ke wallet (fondasi untuk Phase 5)
// ─────────────────────────────────────────────────────────────

export class RefundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RefundError";
  }
}

/**
 * Kembalikan dana item pesanan ke wallet pemilik pesanan (closed-loop, PRD 10).
 * `referenceKey` unik per sumber refund (mis. "auto:failed:<orderItemId>"), sehingga
 * refund yang sama tidak pernah dibayar dua kali. Total refund per item tidak boleh
 * melebihi nilai item.
 */
export type RefundInput = {
  orderItemId: string;
  amount: bigint;
  reason: string;
  type: RefundType;
  referenceKey: string;
  requestedById?: string | null;
  approvedById?: string | null;
};

/**
 * Refund item pesanan ke wallet. Idempoten per `referenceKey`; total refund per item
 * tidak bisa melebihi nilai item. Bisa dijalankan di dalam transaksi pemanggil (`tx`)
 * agar perubahan status pesanan dan refund terjadi atomik.
 */
export async function refundOrderItemToWallet(input: RefundInput, tx?: Prisma.TransactionClient) {
  if (input.amount <= 0n) throw new RefundError("Nominal refund harus lebih dari 0");
  return tx ? refundInTx(tx, input) : db.$transaction((t) => refundInTx(t, input));
}

async function refundInTx(tx: Prisma.TransactionClient, input: RefundInput) {
  const existing = await tx.refund.findUnique({ where: { referenceKey: input.referenceKey } });
  if (existing) return { refund: existing, applied: false as const };

  const itemRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "OrderItem" WHERE "id" = ${input.orderItemId}::uuid FOR UPDATE`;
  if (!itemRows.length) throw new RefundError("Item pesanan tidak ditemukan");
  const item = await tx.orderItem.findUniqueOrThrow({
    where: { id: input.orderItemId },
    select: { unitPrice: true, quantity: true, order: { select: { userId: true } } },
  });
  const total = item.unitPrice * BigInt(item.quantity);
  const refunded = await tx.refund.aggregate({
    where: { orderItemId: input.orderItemId, status: "COMPLETED" },
    _sum: { amount: true },
  });
  const already = refunded._sum.amount ?? 0n;
  if (already + input.amount > total) {
    throw new RefundError(`Refund melebihi nilai item (sudah Rp${already} dari Rp${total})`);
  }

  const refund = await tx.refund.create({
    data: {
      orderItemId: input.orderItemId,
      amount: input.amount,
      reason: input.reason.slice(0, 500),
      type: input.type,
      status: "COMPLETED",
      referenceKey: input.referenceKey,
      requestedById: input.requestedById ?? null,
      approvedById: input.approvedById ?? null,
    },
  });
  const posted = await postToWallet(tx, {
    userId: item.order.userId,
    type: "REFUND",
    direction: "CREDIT",
    amount: input.amount,
    referenceType: "Refund",
    referenceId: refund.id,
    createdById: input.approvedById ?? input.requestedById ?? null,
    note: input.reason,
  });
  const linked = await tx.refund.update({
    where: { id: refund.id },
    data: { walletTransactionId: posted.transaction.id },
  });
  await writeAuditLog({
    tx,
    actorId: input.approvedById ?? input.requestedById ?? null,
    action: "wallet.refund",
    entityType: "Refund",
    entityId: refund.id,
    after: { orderItemId: input.orderItemId, amount: input.amount.toString(), type: input.type },
    reason: input.reason,
  });
  return { refund: linked, applied: true as const };
}

/** Pengaju adjustment (untuk cek maker-checker sebelum re-auth). */
export async function adjustmentRequester(id: string): Promise<string | null> {
  const adj = await db.walletAdjustment.findUnique({ where: { id }, select: { requestedById: true } });
  return adj ? adj.requestedById : null;
}

/** Tandai deposit bermasalah sudah ditinjau: status tetap, catatan ditambahkan, flag dilepas. */
export async function markDepositReviewed(depositId: string, actorId: string, note: string) {
  await db.$transaction(async (tx) => {
    const d = await tx.deposit.findUnique({ where: { id: depositId }, select: { reviewNote: true } });
    if (!d) return;
    const merged = `${d.reviewNote ? `${d.reviewNote} | ` : ""}Ditinjau: ${note}`.slice(0, 1000);
    await tx.deposit.update({ where: { id: depositId }, data: { reviewFlag: false, reviewNote: merged } });
    await writeAuditLog({
      tx,
      actorId,
      action: "deposit.review",
      entityType: "Deposit",
      entityId: depositId,
      reason: note,
    });
  });
}

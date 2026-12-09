import "server-only";
import type { OrderStatus } from "@/generated/prisma/client";
import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";

/**
 * Hak subjek data (PRD 6.4, UU PDP): ekspor data pribadi dan hapus akun mandiri.
 * Hapus akun = anonimisasi: data keuangan (ledger, pesanan, invoice) tetap disimpan sesuai
 * kewajiban retensi, sementara identitas pribadi dihapus dan akun tidak bisa dipakai lagi.
 */

/** Pesanan yang belum final; akun tidak bisa dihapus selama masih ada. */
const OPEN_ORDER_STATUSES: OrderStatus[] = ["PENDING", "PENDING_PAYMENT", "PROCESSING", "UNKNOWN"];

const str = (v: bigint) => v.toString();

/** Semua data pribadi pelanggan dalam bentuk JSON. Data akun pesanan (rahasia) tidak ikut. */
export async function exportPersonalData(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      email: true,
      name: true,
      phone: true,
      createdAt: true,
      emailVerifiedAt: true,
      lastLoginAt: true,
      twoFactorEnabled: true,
      termsVersion: true,
      termsAcceptedAt: true,
      wallet: {
        select: {
          balance: true,
          status: true,
          transactions: {
            orderBy: { createdAt: "asc" },
            select: {
              type: true,
              direction: true,
              amount: true,
              balanceAfter: true,
              note: true,
              createdAt: true,
            },
          },
        },
      },
      deposits: {
        orderBy: { createdAt: "asc" },
        select: {
          amount: true,
          status: true,
          createdAt: true,
          paidAt: true,
          payment: { select: { reference: true } },
        },
      },
      orders: {
        orderBy: { createdAt: "asc" },
        select: {
          orderNumber: true,
          status: true,
          totalAmount: true,
          createdAt: true,
          invoice: { select: { invoiceNumber: true } },
          items: { select: { productName: true, quantity: true, unitPrice: true, status: true } },
        },
      },
      tickets: {
        orderBy: { createdAt: "asc" },
        select: {
          ticketNumber: true,
          subject: true,
          status: true,
          createdAt: true,
          messages: {
            where: { isInternal: false },
            orderBy: { createdAt: "asc" },
            select: { body: true, createdAt: true, authorId: true },
          },
        },
      },
      sessions: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { ip: true, userAgent: true, createdAt: true, lastSeenAt: true, revokedAt: true },
      },
    },
  });
  await writeAuditLog({ actorId: userId, action: "user.export", entityType: "User", entityId: userId });
  return {
    exportedAt: new Date().toISOString(),
    note: "Data akun produk yang kamu beli tidak disertakan karena bersifat rahasia; buka dari halaman pesanan.",
    profile: {
      email: user.email,
      name: user.name,
      phone: user.phone,
      createdAt: user.createdAt,
      emailVerifiedAt: user.emailVerifiedAt,
      lastLoginAt: user.lastLoginAt,
      twoFactorEnabled: user.twoFactorEnabled,
      termsVersion: user.termsVersion,
      termsAcceptedAt: user.termsAcceptedAt,
    },
    wallet: user.wallet
      ? {
          balance: str(user.wallet.balance),
          status: user.wallet.status,
          transactions: user.wallet.transactions.map((t) => ({
            ...t,
            amount: str(t.amount),
            balanceAfter: str(t.balanceAfter),
          })),
        }
      : null,
    deposits: user.deposits.map((d) => ({
      reference: d.payment?.reference ?? null,
      amount: str(d.amount),
      status: d.status,
      createdAt: d.createdAt,
      paidAt: d.paidAt,
    })),
    orders: user.orders.map((o) => ({
      orderNumber: o.orderNumber,
      status: o.status,
      total: str(o.totalAmount),
      createdAt: o.createdAt,
      invoice: o.invoice?.invoiceNumber ?? null,
      items: o.items.map((i) => ({ ...i, unitPrice: str(i.unitPrice) })),
    })),
    tickets: user.tickets.map((t) => ({
      ...t,
      messages: t.messages.map((m) => ({
        from: m.authorId === userId ? "kamu" : "tim Kedai Digi",
        body: m.body,
        createdAt: m.createdAt,
      })),
    })),
    sessions: user.sessions,
  };
}

export type DeletionCheck = { ok: true; balance: bigint } | { ok: false; reasons: string[]; balance: bigint };

/** Apakah akun boleh dihapus sekarang. Saldo tersisa tidak menghalangi, tetapi hangus. */
export async function checkAccountDeletion(userId: string): Promise<DeletionCheck> {
  const [user, openOrders, openDeposits, pendingRefunds] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: { role: true, wallet: { select: { balance: true } } },
    }),
    db.order.count({ where: { userId, status: { in: OPEN_ORDER_STATUSES } } }),
    db.deposit.count({ where: { userId, status: { in: ["PENDING", "WAITING_PAYMENT"] } } }),
    db.refund.count({ where: { status: "PENDING_APPROVAL", orderItem: { order: { userId } } } }),
  ]);
  const balance = user?.wallet?.balance ?? 0n;
  const reasons: string[] = [];
  if (!user || user.role !== "CUSTOMER") reasons.push("Akun staf tidak bisa dihapus sendiri.");
  if (openOrders) reasons.push(`Masih ada ${openOrders} pesanan yang sedang diproses.`);
  if (openDeposits) reasons.push(`Masih ada ${openDeposits} deposit yang menunggu pembayaran.`);
  if (pendingRefunds) reasons.push(`Masih ada ${pendingRefunds} pengajuan refund yang belum diputuskan.`);
  return reasons.length ? { ok: false, reasons, balance } : { ok: true, balance };
}

export class AccountDeletionError extends Error {
  constructor(public readonly reasons: string[]) {
    super(reasons.join(" "));
    this.name = "AccountDeletionError";
  }
}

/**
 * Anonimkan akun pelanggan. Email & nama dihapus, login dimatikan, sesi dicabut, data akun
 * pesanan dihapus, wallet dibekukan (saldo tetap tercatat di ledger, tidak bisa dipakai).
 */
export async function deleteOwnAccount(userId: string) {
  const check = await checkAccountDeletion(userId);
  if (!check.ok) throw new AccountDeletionError(check.reasons);
  const now = new Date();
  await db.$transaction(async (tx) => {
    // Kunci baris user agar dua permintaan bersamaan tidak saling tumpang.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const before = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { status: true } });
    if (before.status === "DELETED") return;
    await tx.user.update({
      where: { id: userId },
      data: {
        email: `deleted+${userId}@deleted.invalid`,
        name: null,
        phone: null,
        passwordHash: null,
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorEnabledAt: null,
        status: "DELETED",
        sessionVersion: { increment: 1 },
      },
    });
    await tx.session.deleteMany({ where: { userId } });
    await tx.account.deleteMany({ where: { userId } });
    await tx.authToken.deleteMany({ where: { userId } });
    await tx.twoFactorRecoveryCode.deleteMany({ where: { userId } });
    await tx.wallet.updateMany({ where: { userId }, data: { status: "FROZEN" } });
    await tx.deliveryPayload.updateMany({
      where: { purgedAt: null, orderItem: { order: { userId } } },
      data: { ciphertext: null, purgedAt: now },
    });
    await writeAuditLog({
      tx,
      actorId: userId,
      action: "user.self_delete",
      entityType: "User",
      entityId: userId,
      after: { status: "DELETED", forfeitedBalance: check.balance.toString() },
    });
  });
}

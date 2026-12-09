import "server-only";
import type { Prisma, WalletTransactionType } from "@/generated/prisma/client";
import { db } from "@/server/db";

export const TX_PAGE_SIZE = 20;
export const TX_TYPES: WalletTransactionType[] = [
  "DEPOSIT",
  "PURCHASE",
  "REFUND",
  "ADJUSTMENT",
  "DEPOSIT_REVERSAL",
];

export function parseTxType(v: unknown): WalletTransactionType | undefined {
  return typeof v === "string" && (TX_TYPES as string[]).includes(v)
    ? (v as WalletTransactionType)
    : undefined;
}

/** Ringkasan wallet + mutasi (tanpa membuat wallet; pengguna baru = saldo 0). */
export async function getWalletView(userId: string, params: { page: number; type?: WalletTransactionType }) {
  const wallet = await db.wallet.findUnique({
    where: { userId },
    select: { id: true, balance: true, status: true, frozenReason: true, updatedAt: true },
  });
  if (!wallet) return { wallet: null, items: [], total: 0, month: { in: 0n, out: 0n }, page: 1, pageCount: 1 };
  const where: Prisma.WalletTransactionWhereInput = {
    walletId: wallet.id,
    ...(params.type ? { type: params.type } : {}),
  };
  const page = Math.max(1, Math.min(params.page, 500));
  const [items, total] = await Promise.all([
    db.walletTransaction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * TX_PAGE_SIZE,
      take: TX_PAGE_SIZE,
      select: {
        id: true,
        type: true,
        direction: true,
        amount: true,
        balanceAfter: true,
        referenceType: true,
        referenceId: true,
        note: true,
        createdAt: true,
      },
    }),
    db.walletTransaction.count({ where }),
  ]);
  // Ringkasan bulan berjalan (WIB): total masuk & keluar.
  const wib = new Date(Date.now() + 7 * 3600_000);
  const monthStart = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), 1) - 7 * 3600_000);
  const sums = await db.walletTransaction.groupBy({
    by: ["direction"],
    where: { walletId: wallet.id, createdAt: { gte: monthStart } },
    _sum: { amount: true },
  });
  const month = {
    in: sums.find((r) => r.direction === "CREDIT")?._sum.amount ?? 0n,
    out: sums.find((r) => r.direction === "DEBIT")?._sum.amount ?? 0n,
  };
  return { wallet, items, total, month, page, pageCount: Math.max(1, Math.ceil(total / TX_PAGE_SIZE)) };
}

export async function listUserDeposits(userId: string, page: number) {
  const size = 20;
  const p = Math.max(1, Math.min(page, 500));
  const [items, total] = await Promise.all([
    db.deposit.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip: (p - 1) * size,
      take: size,
      select: {
        id: true,
        amount: true,
        status: true,
        provider: true,
        createdAt: true,
        paidAt: true,
        expiresAt: true,
        reviewFlag: true,
        payment: { select: { reference: true } },
      },
    }),
    db.deposit.count({ where: { userId } }),
  ]);
  return { items, total, page: p, pageCount: Math.max(1, Math.ceil(total / size)) };
}

// ─────────────── Admin ───────────────

export async function findCustomerByEmail(email: string) {
  return db.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, email: true, name: true, role: true, status: true, createdAt: true },
  });
}

export async function walletTotals() {
  const agg = await db.wallet.aggregate({ _sum: { balance: true }, _count: { _all: true } });
  const frozen = await db.wallet.count({ where: { status: "FROZEN" } });
  return { totalBalance: agg._sum.balance ?? 0n, wallets: agg._count._all, frozen };
}

export async function listAdjustments(params: {
  status?: "PENDING" | "ALL";
  walletId?: string;
  take?: number;
}) {
  return db.walletAdjustment.findMany({
    where: {
      ...(params.status === "PENDING" ? { status: "PENDING" } : {}),
      ...(params.walletId ? { walletId: params.walletId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: params.take ?? 50,
    select: {
      id: true,
      direction: true,
      amount: true,
      reason: true,
      status: true,
      createdAt: true,
      decidedAt: true,
      decisionNote: true,
      requestedById: true,
      requestedBy: { select: { email: true, name: true } },
      decidedBy: { select: { email: true } },
      wallet: { select: { balance: true, user: { select: { id: true, email: true } } } },
    },
  });
}

export const DEPOSIT_FILTERS = [
  "review",
  "ALL",
  "PAID",
  "WAITING_PAYMENT",
  "EXPIRED",
  "FAILED",
  "CANCELLED",
  "REJECTED",
  "REVERSED",
] as const;
export type DepositFilter = (typeof DEPOSIT_FILTERS)[number];

export async function listAdminDeposits(filter: DepositFilter, page: number, q?: string) {
  const byFilter: Prisma.DepositWhereInput =
    filter === "review" ? { reviewFlag: true } : filter === "ALL" ? {} : { status: filter };
  // Pencarian kode pembayaran (DEP-…) atau email pelanggan, untuk keluhan "sudah bayar".
  const term = q?.trim().slice(0, 100);
  const where: Prisma.DepositWhereInput = term
    ? /^DEP-/i.test(term)
      ? { payment: { reference: term.toUpperCase() } }
      : { user: { email: { contains: term.toLowerCase() } } }
    : byFilter;
  const size = 50;
  const p = Math.max(1, Math.min(page, 500));
  const [items, total, reviewCount] = await Promise.all([
    db.deposit.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (p - 1) * size,
      take: size,
      select: {
        id: true,
        amount: true,
        status: true,
        provider: true,
        reviewFlag: true,
        reviewNote: true,
        createdAt: true,
        paidAt: true,
        expiresAt: true,
        user: { select: { email: true } },
        payment: { select: { reference: true, providerReference: true, uniqueCode: true, status: true } },
      },
    }),
    db.deposit.count({ where }),
    db.deposit.count({ where: { reviewFlag: true } }),
  ]);
  return { items, total, reviewCount, page: p, pageCount: Math.max(1, Math.ceil(total / size)) };
}

/** Saldo & status wallet satu pengguna (null bila belum punya wallet). */
export function getWalletBalance(userId: string) {
  return db.wallet.findUnique({ where: { userId }, select: { balance: true, status: true } });
}

/** Deposit milik pelanggan beserta pembayarannya (null bila bukan miliknya). */
export function getUserDeposit(userId: string, id: string) {
  return db.deposit.findFirst({ where: { id, userId }, include: { payment: true } });
}

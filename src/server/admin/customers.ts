import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";
import { sendEmail } from "@/server/email/send";

/**
 * Manajemen pelanggan (PRD 15). Modul ini hanya menyentuh akun ber-role CUSTOMER;
 * akun staf dikelola terpisah (admins.manage) agar staf tidak bisa saling membekukan.
 */

export class CustomerAdminError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CustomerAdminError";
  }
}

export const CUSTOMER_FILTERS = ["all", "suspended", "frozen", "unverified"] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];

export async function listCustomers(input: { filter: CustomerFilter; q?: string; page: number }) {
  const size = 50;
  const page = Math.max(1, Math.min(input.page, 500));
  const term = input.q?.trim().toLowerCase().slice(0, 100);
  const where: Prisma.UserWhereInput = {
    role: "CUSTOMER",
    status: { not: "DELETED" },
    ...(input.filter === "suspended" ? { status: "SUSPENDED" } : {}),
    ...(input.filter === "frozen" ? { wallet: { status: "FROZEN" } } : {}),
    ...(input.filter === "unverified" ? { emailVerifiedAt: null } : {}),
    ...(term
      ? { OR: [{ email: { contains: term } }, { name: { contains: term, mode: "insensitive" } }] }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * size,
      take: size,
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        emailVerifiedAt: true,
        createdAt: true,
        lastLoginAt: true,
        wallet: { select: { balance: true, status: true } },
        _count: { select: { orders: true } },
      },
    }),
    db.user.count({ where }),
  ]);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / size)) };
}

export async function getCustomer(id: string) {
  const user = await db.user.findFirst({
    where: { id, role: "CUSTOMER" },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      status: true,
      emailVerifiedAt: true,
      twoFactorEnabled: true,
      lastLoginAt: true,
      failedLoginCount: true,
      lockedUntil: true,
      createdAt: true,
      wallet: {
        select: {
          id: true,
          balance: true,
          status: true,
          frozenReason: true,
          transactions: {
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
              id: true,
              type: true,
              direction: true,
              amount: true,
              balanceAfter: true,
              note: true,
              referenceType: true,
              createdAt: true,
            },
          },
        },
      },
      orders: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { orderNumber: true, status: true, totalAmount: true, createdAt: true },
      },
      deposits: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          amount: true,
          status: true,
          reviewFlag: true,
          createdAt: true,
          payment: { select: { reference: true } },
        },
      },
      tickets: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { ticketNumber: true, subject: true, status: true, createdAt: true },
      },
      customerNotes: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, body: true, createdAt: true, author: { select: { email: true, name: true } } },
      },
    },
  });
  if (!user) return null;
  const [spent, orderCount, depositSum] = await Promise.all([
    db.order.aggregate({
      where: { userId: id, status: { in: ["COMPLETED", "PARTIAL"] } },
      _sum: { totalAmount: true },
    }),
    db.order.count({ where: { userId: id } }),
    db.deposit.aggregate({ where: { userId: id, status: "PAID" }, _sum: { amount: true } }),
  ]);
  return {
    ...user,
    stats: {
      spent: spent._sum.totalAmount ?? 0n,
      orders: orderCount,
      deposited: depositSum._sum.amount ?? 0n,
    },
  };
}

async function lockCustomer(tx: Prisma.TransactionClient, userId: string) {
  const u = await tx.user.findFirst({
    where: { id: userId, role: "CUSTOMER" },
    select: { id: true, status: true, email: true },
  });
  if (!u) throw new CustomerAdminError("Pelanggan tidak ditemukan");
  return u;
}

/** Bekukan / cairkan wallet. Wallet FROZEN menahan debit (pembelian), deposit tetap masuk. */
export async function setWalletFrozen(input: {
  userId: string;
  frozen: boolean;
  reason: string;
  actorId: string;
}) {
  return db.$transaction(async (tx) => {
    await lockCustomer(tx, input.userId);
    const wallet = await tx.wallet.findUnique({ where: { userId: input.userId } });
    if (!wallet) throw new CustomerAdminError("Pelanggan belum punya wallet");
    if ((wallet.status === "FROZEN") === input.frozen)
      throw new CustomerAdminError(input.frozen ? "Wallet sudah dibekukan" : "Wallet tidak sedang dibekukan");
    await tx.wallet.update({
      where: { id: wallet.id },
      data: { status: input.frozen ? "FROZEN" : "ACTIVE", frozenReason: input.frozen ? input.reason : null },
    });
    await writeAuditLog({
      tx,
      actorId: input.actorId,
      action: input.frozen ? "wallet.freeze" : "wallet.unfreeze",
      entityType: "Wallet",
      entityId: wallet.id,
      before: { status: wallet.status, frozenReason: wallet.frozenReason },
      after: { status: input.frozen ? "FROZEN" : "ACTIVE" },
      reason: input.reason,
    });
  });
}

/** Tangguhkan / aktifkan akun. Menangguhkan juga mengeluarkan semua sesi pelanggan. */
export async function setUserSuspended(input: {
  userId: string;
  suspended: boolean;
  reason: string;
  actorId: string;
}) {
  return db.$transaction(async (tx) => {
    const u = await lockCustomer(tx, input.userId);
    if ((u.status === "SUSPENDED") === input.suspended)
      throw new CustomerAdminError(
        input.suspended ? "Akun sudah ditangguhkan" : "Akun tidak sedang ditangguhkan",
      );
    await tx.user.update({
      where: { id: u.id },
      data: {
        status: input.suspended ? "SUSPENDED" : "ACTIVE",
        ...(input.suspended ? { sessionVersion: { increment: 1 } } : {}),
      },
    });
    if (input.suspended) await tx.session.deleteMany({ where: { userId: u.id } });
    await writeAuditLog({
      tx,
      actorId: input.actorId,
      action: input.suspended ? "user.suspend" : "user.reactivate",
      entityType: "User",
      entityId: u.id,
      before: { status: u.status },
      after: { status: input.suspended ? "SUSPENDED" : "ACTIVE" },
      reason: input.reason,
    });
  });
}

/** Reset 2FA pelanggan (SUPER_ADMIN): mis. HP hilang dan kode pemulihan tidak ada. */
export async function resetCustomerTwoFactor(input: { userId: string; reason: string; actorId: string }) {
  const email = await db.$transaction(async (tx) => {
    const u = await lockCustomer(tx, input.userId);
    await tx.twoFactorRecoveryCode.deleteMany({ where: { userId: u.id } });
    await tx.user.update({
      where: { id: u.id },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorEnabledAt: null,
        sessionVersion: { increment: 1 },
      },
    });
    await tx.session.deleteMany({ where: { userId: u.id } });
    await writeAuditLog({
      tx,
      actorId: input.actorId,
      action: "user.reset_2fa",
      entityType: "User",
      entityId: u.id,
      reason: input.reason,
    });
    return u.email;
  });
  await sendEmail({
    to: email,
    template: "notification",
    props: {
      title: "Verifikasi dua langkah akunmu direset",
      lines: [
        "Atas permintaanmu, tim Kedai Digi mereset verifikasi dua langkah (2FA) di akunmu.",
        "Silakan masuk lagi lalu aktifkan 2FA kembali dari halaman Keamanan.",
        "Jika kamu tidak meminta ini, segera hubungi kami dan ganti password.",
      ],
      ctaLabel: "Masuk",
      ctaPath: "/login",
    },
  });
}

export async function addCustomerNote(input: { userId: string; body: string; actorId: string }) {
  const body = input.body.trim();
  if (body.length < 1 || body.length > 2000) throw new CustomerAdminError("Catatan 1–2000 karakter");
  return db.$transaction(async (tx) => {
    await lockCustomer(tx, input.userId);
    return tx.customerNote.create({ data: { userId: input.userId, authorId: input.actorId, body } });
  });
}

/** Ambang sinyal risiko (PRD 19: deteksi pola klaim refund berulang). */
export const RISK_MANUAL_REFUNDS_90D = 3;

/**
 * Sinyal risiko pelanggan untuk admin (PRD 19): akun lain yang memakai IP yang sama dalam 90
 * hari, refund manual berulang, dan deposit yang pernah masuk antrean review. Ini petunjuk
 * untuk diperiksa manusia, bukan pemblokiran otomatis (IP bisa dipakai bersama, mis. kantor).
 */
export async function getRiskSignals(userId: string) {
  const since = new Date(Date.now() - 90 * 86_400_000);
  const sessions = await db.session.findMany({
    where: { userId, ip: { not: null }, createdAt: { gte: since } },
    select: { ip: true },
    distinct: ["ip"],
    take: 50,
  });
  const ips = sessions.map((s) => s.ip!).filter(Boolean);
  const [shared, manualRefunds, autoRefunds, reviewedDeposits] = await Promise.all([
    ips.length
      ? db.session.findMany({
          where: { ip: { in: ips }, userId: { not: userId }, createdAt: { gte: since } },
          select: { ip: true, user: { select: { id: true, email: true, status: true, role: true } } },
          distinct: ["userId"],
          take: 20,
        })
      : Promise.resolve([]),
    db.refund.count({
      where: {
        type: "MANUAL",
        status: { in: ["COMPLETED", "PENDING_APPROVAL"] },
        createdAt: { gte: since },
        orderItem: { order: { userId } },
      },
    }),
    db.refund.count({
      where: {
        type: "AUTO",
        status: "COMPLETED",
        createdAt: { gte: since },
        orderItem: { order: { userId } },
      },
    }),
    db.deposit.count({ where: { userId, OR: [{ reviewFlag: true }, { reviewNote: { not: null } }] } }),
  ]);
  const sharedAccounts = shared
    .filter((s) => s.user.role === "CUSTOMER")
    .map((s) => ({ id: s.user.id, email: s.user.email, status: s.user.status, ip: s.ip! }));
  const flags: string[] = [];
  if (sharedAccounts.length) flags.push(`${sharedAccounts.length} akun lain memakai IP yang sama (90 hari)`);
  if (manualRefunds >= RISK_MANUAL_REFUNDS_90D) flags.push(`${manualRefunds} refund manual dalam 90 hari`);
  if (reviewedDeposits >= 2) flags.push(`${reviewedDeposits} deposit pernah masuk antrean review`);
  return { flags, sharedAccounts, manualRefunds, autoRefunds, reviewedDeposits };
}

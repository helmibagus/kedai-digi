import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { hit, RATE_LIMITS } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { getLogger } from "@/server/observability/logger";
import { getMaintenance } from "@/server/ops/settings";
import { getPaymentConfig } from "@/server/wallet/config";
import { getPaymentAdapter } from "./registry";
import { PaymentProviderError } from "./types";

const log = getLogger({ module: "deposit" });

/** Deposit yang belum dibayar & belum lewat batas waktu masih bisa dipakai ulang. */
const REUSE_MIN_REMAINING_MS = 3 * 60_000;
/** Payment PENDING tanpa QR setelah selang ini dianggap gagal dibuat (request terputus). */
const STUCK_PENDING_MS = 10 * 60_000;
/**
 * Jeda setelah expiresAt sebelum kita sendiri menandai EXPIRED. Gateway berbasis notifikasi
 * HP bisa terlambat beberapa menit; webhook "paid" yang datang setelah itu tetap ditangani
 * lewat antrean review.
 */
export const EXPIRY_GRACE_MS = 10 * 60_000;

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Referensi pembayaran yang mudah dibacakan ke CS: DEP-261207-7KQ2MX. */
export function newPaymentReference(now = new Date()): string {
  const wib = new Date(now.getTime() + 7 * 3600_000);
  const ymd = wib.toISOString().slice(2, 10).replace(/-/g, "");
  const bytes = randomBytes(6);
  const tail = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `DEP-${ymd}-${tail}`;
}

/** Awal hari WIB (UTC+7) untuk `now`, dalam UTC. */
export function startOfWibDay(now: Date): Date {
  const wib = new Date(now.getTime() + 7 * 3600_000);
  wib.setUTCHours(0, 0, 0, 0);
  return new Date(wib.getTime() - 7 * 3600_000);
}

export type CreateDepositResult =
  { ok: true; depositId: string; reused: boolean } | { ok: false; message: string };

/**
 * Buat deposit QRIS:
 * 1. Dalam transaksi + advisory lock per pelanggan: cek batas, pakai ulang deposit dengan
 *    nominal sama yang masih berlaku (klik ganda / refresh), lalu catat Payment + Deposit PENDING.
 * 2. Minta QRIS ke gateway (di luar transaksi; tidak diulang otomatis).
 * 3. Simpan QR → WAITING_PAYMENT. Gagal → FAILED, pelanggan diberi pesan jelas.
 *
 * Nominal deposit disimpan = nominal yang harus dibayar (termasuk kode unik), sehingga
 * kode unik ikut menjadi saldo pelanggan.
 */
export async function createDeposit(input: {
  userId: string;
  amount: bigint;
  customerName: string;
  requestId?: string;
  now?: Date;
  /**
   * false untuk pembayaran pesanan (QRIS langsung): selalu buat tagihan baru, jangan pakai
   * ulang deposit lain bernominal sama milik pelanggan.
   */
  reuse?: boolean;
  /** Halaman tujuan setelah bayar (default halaman deposit). */
  returnPath?: string;
}): Promise<CreateDepositResult> {
  const now = input.now ?? new Date();
  const maintenance = await getMaintenance();
  if (maintenance.enabled) return { ok: false, message: maintenance.message! };
  const config = await getPaymentConfig();
  const adapter = getPaymentAdapter({ requestId: input.requestId });
  if (!config.qrisEnabled || !adapter) return { ok: false, message: "Deposit QRIS belum tersedia." };
  if (input.amount < config.minDeposit || input.amount > config.maxDeposit) {
    return { ok: false, message: "Nominal deposit di luar batas." };
  }

  const wallet = await db.wallet.findUnique({ where: { userId: input.userId }, select: { status: true } });
  if (wallet?.status === "FROZEN") {
    return { ok: false, message: "Akun kamu sedang ditinjau. Hubungi CS untuk melanjutkan deposit." };
  }

  const limit = await hit(`deposit:create:${input.userId}`, RATE_LIMITS.depositsPerUser);
  if (!limit.ok) return { ok: false, message: "Terlalu banyak permintaan deposit. Coba lagi nanti." };

  const reserved = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`deposit:${input.userId}`}, 0))`;
    const open = await tx.deposit.findMany({
      where: { userId: input.userId, status: { in: ["PENDING", "WAITING_PAYMENT"] } },
      include: { payment: { select: { uniqueCode: true, createdAt: true } } },
      orderBy: { createdAt: "desc" },
    });
    const live = open.filter((d) =>
      d.status === "PENDING"
        ? now.getTime() - d.createdAt.getTime() < STUCK_PENDING_MS
        : (d.expiresAt?.getTime() ?? 0) > now.getTime(),
    );
    const same = live.find((d) => {
      const base = d.amount - (d.payment?.uniqueCode ?? 0n);
      if (base !== input.amount) return false;
      return d.status === "PENDING" || (d.expiresAt?.getTime() ?? 0) - now.getTime() > REUSE_MIN_REMAINING_MS;
    });
    if (same && input.reuse !== false) return { kind: "reuse" as const, depositId: same.id };
    if (live.length >= config.maxOpenPerUser) {
      return {
        kind: "error" as const,
        message: `Masih ada ${live.length} deposit yang menunggu pembayaran. Selesaikan atau tunggu kedaluwarsa dulu.`,
      };
    }

    const today = await tx.deposit.aggregate({
      where: {
        userId: input.userId,
        createdAt: { gte: startOfWibDay(now) },
        status: { in: ["PENDING", "WAITING_PAYMENT", "PAID"] },
      },
      _sum: { amount: true },
    });
    const used = today._sum.amount ?? 0n;
    if (used + input.amount > config.dailyMaxPerUser) {
      const left = config.dailyMaxPerUser - used;
      return {
        kind: "error" as const,
        message:
          left >= config.minDeposit
            ? `Batas deposit harian tersisa Rp${left.toLocaleString("id-ID")}.`
            : "Batas deposit harian sudah tercapai. Coba lagi besok.",
      };
    }

    const payment = await tx.payment.create({
      data: {
        userId: input.userId,
        provider: adapter.code,
        paymentMethod: adapter.method,
        reference: newPaymentReference(now),
        amount: input.amount,
        status: "PENDING",
      },
    });
    const deposit = await tx.deposit.create({
      data: {
        userId: input.userId,
        amount: input.amount,
        provider: adapter.code,
        paymentId: payment.id,
        status: "PENDING",
      },
    });
    return {
      kind: "created" as const,
      depositId: deposit.id,
      paymentId: payment.id,
      reference: payment.reference,
    };
  });

  if (reserved.kind === "error") return { ok: false, message: reserved.message };
  if (reserved.kind === "reuse") return { ok: true, depositId: reserved.depositId, reused: true };

  try {
    const qris = await adapter.createQris({
      reference: reserved.reference,
      amount: input.amount,
      customerName: input.customerName,
      returnUrl: `${env().APP_URL}${input.returnPath ?? `/dashboard/deposit/${reserved.depositId}`}`,
      expiresInMinutes: config.expirationMinutes,
    });
    await db.$transaction([
      db.payment.update({
        where: { id: reserved.paymentId },
        data: {
          status: "WAITING_PAYMENT",
          providerReference: qris.providerReference,
          amount: qris.totalAmount,
          uniqueCode: qris.uniqueCode,
          qrString: qris.qrString,
          checkoutUrl: qris.checkoutUrl,
          expiresAt: qris.expiresAt,
        },
      }),
      db.deposit.update({
        where: { id: reserved.depositId },
        data: { status: "WAITING_PAYMENT", amount: qris.totalAmount, expiresAt: qris.expiresAt },
      }),
    ]);
    return { ok: true, depositId: reserved.depositId, reused: false };
  } catch (error) {
    log.error({ err: error, depositId: reserved.depositId }, "gagal membuat QRIS");
    await db.$transaction([
      db.payment.update({ where: { id: reserved.paymentId }, data: { status: "FAILED" } }),
      db.deposit.update({ where: { id: reserved.depositId }, data: { status: "FAILED" } }),
    ]);
    return {
      ok: false,
      message:
        error instanceof PaymentProviderError
          ? "Gateway pembayaran sedang bermasalah. Coba lagi beberapa saat lagi."
          : "Deposit gagal dibuat. Coba lagi.",
    };
  }
}

/**
 * Tandai pembayaran yang lewat batas waktu (+ jeda) sebagai EXPIRED, dan PENDING yang
 * macet (gateway tidak pernah membalas) sebagai FAILED. `userId` membatasi ke satu
 * pelanggan (dipanggil saat halaman dibuka); tanpa itu untuk semua (cron).
 */
export async function expireStaleDeposits(opts: { userId?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - EXPIRY_GRACE_MS);
  const stuckCutoff = new Date(now.getTime() - STUCK_PENDING_MS);
  const user = opts.userId ? { userId: opts.userId } : {};

  return db.$transaction(async (tx) => {
    const expired = await tx.payment.findMany({
      where: { ...user, status: "WAITING_PAYMENT", expiresAt: { lt: cutoff } },
      select: { id: true },
      take: 500,
    });
    const stuck = await tx.payment.findMany({
      where: { ...user, status: "PENDING", createdAt: { lt: stuckCutoff } },
      select: { id: true },
      take: 500,
    });
    const expiredIds = expired.map((p) => p.id);
    const stuckIds = stuck.map((p) => p.id);
    if (expiredIds.length) {
      // Syarat status diulang di UPDATE: webhook "paid" yang menang balapan tidak tertimpa.
      await tx.payment.updateMany({
        where: { id: { in: expiredIds }, status: "WAITING_PAYMENT" },
        data: { status: "EXPIRED" },
      });
      await tx.deposit.updateMany({
        where: { paymentId: { in: expiredIds }, status: "WAITING_PAYMENT" },
        data: { status: "EXPIRED" },
      });
      await cancelUnpaidOrders(tx, expiredIds, "Waktu pembayaran QRIS habis");
    }
    if (stuckIds.length) {
      await tx.payment.updateMany({
        where: { id: { in: stuckIds }, status: "PENDING" },
        data: { status: "FAILED" },
      });
      await tx.deposit.updateMany({
        where: { paymentId: { in: stuckIds }, status: "PENDING" },
        data: { status: "FAILED" },
      });
      await cancelUnpaidOrders(tx, stuckIds, "Kode QRIS gagal dibuat");
    }
    return { expired: expiredIds.length, failed: stuckIds.length };
  });
}

/**
 * Pesanan QRIS langsung yang pembayarannya tidak jadi (kedaluwarsa / gagal / dibatalkan) →
 * CANCELLED. Hanya yang masih PENDING_PAYMENT; pesanan yang sudah dibayar tidak tersentuh.
 */
export async function cancelUnpaidOrders(tx: Prisma.TransactionClient, paymentIds: string[], note: string) {
  if (!paymentIds.length) return 0;
  const orders = await tx.order.findMany({
    where: { paymentId: { in: paymentIds }, status: "PENDING_PAYMENT" },
    select: { id: true },
  });
  for (const o of orders) {
    const n = await tx.order.updateMany({ where: { id: o.id, status: "PENDING_PAYMENT" }, data: { status: "CANCELLED" } });
    if (!n.count) continue;
    await tx.orderItem.updateMany({ where: { orderId: o.id, status: "PENDING_PAYMENT" }, data: { status: "CANCELLED" } });
    await tx.orderStatusHistory.create({
      data: { orderId: o.id, fromStatus: "PENDING_PAYMENT", toStatus: "CANCELLED", note },
    });
  }
  return orders.length;
}

/** Pelanggan membatalkan deposit yang belum dibayar. */
export async function cancelDeposit(depositId: string, userId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const d = await tx.deposit.findFirst({
      where: { id: depositId, userId },
      select: { paymentId: true, status: true },
    });
    if (!d || (d.status !== "WAITING_PAYMENT" && d.status !== "PENDING")) return false;
    const n = await tx.deposit.updateMany({
      where: { id: depositId, status: { in: ["WAITING_PAYMENT", "PENDING"] } },
      data: { status: "CANCELLED" },
    });
    if (n.count === 1 && d.paymentId) await cancelUnpaidOrders(tx, [d.paymentId], "Dibatalkan pelanggan");
    // Payment tetap WAITING sampai kedaluwarsa: QR mungkin sudah dipindai. Bila tetap
    // dibayar, webhook "paid" masuk antrean review (deposit CANCELLED), bukan hilang.
    return n.count === 1;
  });
}

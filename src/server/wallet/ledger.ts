import "server-only";
import type { Prisma, TransactionDirection, WalletTransactionType } from "@/generated/prisma/client";

/**
 * Inti ledger wallet (PRD 6.5). SEMUA perubahan saldo lewat `postToWallet`.
 *
 * - Baris Wallet dikunci (SELECT … FOR UPDATE) selama transaksi database, sehingga dua
 *   mutasi bersamaan pada wallet yang sama berjalan berurutan.
 * - Idempoten: (type, referenceType, referenceId) unik. Memanggil ulang dengan referensi
 *   yang sama mengembalikan entri lama tanpa mengubah saldo (`applied: false`).
 * - Saldo tidak pernah negatif (dicek di sini dan dijaga CHECK constraint database).
 * - Ledger append-only (trigger database); koreksi = entri baru, bukan mengubah entri lama.
 * - Wallet FROZEN tidak bisa dipakai untuk debit, kecuali operasi yang diizinkan eksplisit
 *   (mis. DEPOSIT_REVERSAL, adjustment yang disetujui SUPER_ADMIN).
 */

export class InsufficientBalanceError extends Error {
  constructor(
    readonly balance: bigint,
    readonly amount: bigint,
  ) {
    super("Saldo tidak cukup");
    this.name = "InsufficientBalanceError";
  }
}

export class WalletFrozenError extends Error {
  constructor() {
    super("Wallet sedang dibekukan");
    this.name = "WalletFrozenError";
  }
}

export type PostInput = {
  userId: string;
  type: WalletTransactionType;
  direction: TransactionDirection;
  amount: bigint;
  referenceType: string;
  referenceId: string;
  createdById?: string | null;
  note?: string | null;
  /** Izinkan debit walau wallet FROZEN (hanya untuk operasi koreksi). */
  allowFrozen?: boolean;
};

export type LockedWallet = { id: string; balance: bigint; status: "ACTIVE" | "FROZEN" };

/** Ambil (atau buat) wallet pengguna dan kunci barisnya sampai transaksi selesai. */
export async function lockWallet(tx: Prisma.TransactionClient, userId: string): Promise<LockedWallet> {
  await tx.$executeRaw`
    INSERT INTO "Wallet" ("userId", "updatedAt") VALUES (${userId}::uuid, now())
    ON CONFLICT ("userId") DO NOTHING`;
  const rows = await tx.$queryRaw<LockedWallet[]>`
    SELECT "id", "balance", "status"::text AS "status" FROM "Wallet" WHERE "userId" = ${userId}::uuid FOR UPDATE`;
  const wallet = rows[0];
  if (!wallet) throw new Error("Wallet tidak ditemukan");
  return { ...wallet, balance: BigInt(wallet.balance) };
}

export async function postToWallet(tx: Prisma.TransactionClient, input: PostInput) {
  if (input.amount <= 0n) throw new RangeError("Nominal mutasi harus lebih dari 0");
  const wallet = await lockWallet(tx, input.userId);

  const existing = await tx.walletTransaction.findUnique({
    where: {
      type_referenceType_referenceId: {
        type: input.type,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
      },
    },
  });
  if (existing) {
    if (existing.walletId !== wallet.id) throw new Error("Referensi ledger dipakai wallet lain");
    return { transaction: existing, applied: false as const, walletId: wallet.id };
  }

  const isDebit = input.direction === "DEBIT";
  if (isDebit && wallet.status === "FROZEN" && !input.allowFrozen) throw new WalletFrozenError();
  if (isDebit && wallet.balance < input.amount)
    throw new InsufficientBalanceError(wallet.balance, input.amount);

  const balanceAfter = isDebit ? wallet.balance - input.amount : wallet.balance + input.amount;
  const transaction = await tx.walletTransaction.create({
    data: {
      walletId: wallet.id,
      type: input.type,
      direction: input.direction,
      amount: input.amount,
      balanceBefore: wallet.balance,
      balanceAfter,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      createdById: input.createdById ?? null,
      note: input.note?.slice(0, 500) ?? null,
    },
  });
  await tx.wallet.update({
    where: { id: wallet.id },
    data: { balance: balanceAfter, version: { increment: 1 } },
  });
  return { transaction, applied: true as const, walletId: wallet.id };
}

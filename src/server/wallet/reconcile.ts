import "server-only";
import { db } from "@/server/db";
import { getLogger } from "@/server/observability/logger";

const log = getLogger({ module: "wallet-reconcile" });

export type ReconcileMismatch = { walletId: string; userId: string; balance: bigint; ledger: bigint };

export type ReconcileResult = {
  checkedAt: string;
  wallets: number;
  /** Total saldo pelanggan = kewajiban (liability), bukan pendapatan (PRD 6.5). */
  totalBalance: bigint;
  mismatches: ReconcileMismatch[];
};

/**
 * Rekonsiliasi ledger (target PRD: selisih 0 rupiah setiap hari): saldo setiap wallet harus
 * sama dengan jumlah kredit dikurangi debit di ledger-nya. Hasil disimpan di JobRun dan
 * ditampilkan di admin; selisih apa pun dicatat sebagai error.
 */
export async function reconcileWallets(): Promise<ReconcileResult> {
  const job = await db.jobRun.create({ data: { job: "wallet-reconcile" } });
  try {
    const rows = await db.$queryRaw<
      Array<{ walletId: string; userId: string; balance: bigint; ledger: bigint | null }>
    >`
      SELECT w."id" AS "walletId", w."userId", w."balance",
             COALESCE(SUM(CASE WHEN t."direction" = 'CREDIT' THEN t."amount" ELSE -t."amount" END), 0)::bigint AS "ledger"
      FROM "Wallet" w
      LEFT JOIN "WalletTransaction" t ON t."walletId" = w."id"
      GROUP BY w."id"`;
    let total = 0n;
    const mismatches: ReconcileMismatch[] = [];
    for (const r of rows) {
      const balance = BigInt(r.balance);
      const ledger = BigInt(r.ledger ?? 0);
      total += balance;
      if (balance !== ledger) mismatches.push({ walletId: r.walletId, userId: r.userId, balance, ledger });
    }
    const result: ReconcileResult = {
      checkedAt: new Date().toISOString(),
      wallets: rows.length,
      totalBalance: total,
      mismatches,
    };
    await db.jobRun.update({
      where: { id: job.id },
      data: {
        status: mismatches.length ? "FAILED" : "SUCCEEDED",
        finishedAt: new Date(),
        itemCount: rows.length,
        error: mismatches.length
          ? `${mismatches.length} wallet selisih: ${mismatches
              .slice(0, 5)
              .map((m) => `${m.walletId} saldo ${m.balance} vs ledger ${m.ledger}`)
              .join("; ")}`.slice(0, 500)
          : null,
      },
    });
    if (mismatches.length) log.error({ count: mismatches.length }, "rekonsiliasi wallet menemukan selisih");
    return result;
  } catch (error) {
    await db.jobRun.update({
      where: { id: job.id },
      data: { status: "FAILED", finishedAt: new Date(), error: (error as Error).message.slice(0, 500) },
    });
    throw error;
  }
}

export async function lastReconcile() {
  return db.jobRun.findFirst({
    where: { job: "wallet-reconcile" },
    orderBy: { startedAt: "desc" },
    select: { status: true, startedAt: true, itemCount: true, error: true },
  });
}

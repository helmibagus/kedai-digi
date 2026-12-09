/**
 * Cocokkan setiap saldo wallet dengan ledger-nya. Dipakai setelah restore backup
 * (PRD §27 skenario 10) dan untuk rekonsiliasi harian manual saat soft launch.
 *
 *   DATABASE_URL=... pnpm ops:reconcile
 *
 * Keluar dengan kode 1 bila ada selisih. Tidak mengubah saldo apa pun (hanya mencatat JobRun).
 */
import "dotenv/config";
import { db } from "@/server/db";
import { reconcileWallets } from "@/server/wallet/reconcile";

const rp = (n: bigint) => `Rp${n.toLocaleString("id-ID")}`;

const r = await reconcileWallets();
const ledgerTotal = await db.$queryRaw<Array<{ credit: bigint; debit: bigint }>>`
  SELECT COALESCE(SUM(amount) FILTER (WHERE direction = 'CREDIT'), 0)::bigint AS credit,
         COALESCE(SUM(amount) FILTER (WHERE direction = 'DEBIT'), 0)::bigint AS debit
  FROM "WalletTransaction"`;
const { credit, debit } = ledgerTotal[0]!;

console.log(`Rekonsiliasi ${r.checkedAt}`);
console.log(`  wallet diperiksa : ${r.wallets}`);
console.log(`  total saldo      : ${rp(r.totalBalance)}`);
console.log(`  ledger kredit    : ${rp(credit)}`);
console.log(`  ledger debit     : ${rp(debit)}`);
console.log(`  ledger bersih    : ${rp(credit - debit)}`);

const totalOk = credit - debit === r.totalBalance;
if (!totalOk) console.error("  ✗ total saldo ≠ ledger bersih");
if (r.mismatches.length) {
  console.error(`  ✗ ${r.mismatches.length} wallet selisih:`);
  for (const m of r.mismatches.slice(0, 50)) {
    console.error(`    wallet ${m.walletId}: saldo ${rp(m.balance)} vs ledger ${rp(m.ledger)}`);
  }
}
await db.$disconnect();
if (!totalOk || r.mismatches.length) process.exit(1);
console.log("  ✓ semua saldo cocok dengan ledger");

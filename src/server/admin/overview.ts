import "server-only";
import { db } from "@/server/db";
import { getMaintenance } from "@/server/ops/settings";
import { getSupplierAdapter } from "@/server/supplier/registry";
import { getPaymentConfig } from "@/server/wallet/config";
import { addDays, salesByDay, todayWib, wibRange } from "./metrics";

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);

/** Saldo supplier untuk ditampilkan; gagal dicek tidak menggagalkan halaman. */
export async function supplierBalanceLabel(): Promise<string> {
  const adapter = getSupplierAdapter();
  if (!adapter) return "Belum terhubung";
  try {
    const b = await adapter.getBalance();
    return `${b.amount} ${b.currency}`;
  } catch {
    return "Tidak bisa dicek";
  }
}

/** Pesanan yang perlu dicek admin: UNKNOWN, atau PROCESSING lebih dari 30 menit. */
export const attentionOrderWhere = () => ({
  OR: [{ status: "UNKNOWN" as const }, { status: "PROCESSING" as const, createdAt: { lt: minutesAgo(30) } }],
});

/**
 * Data Ringkasan admin (PRD 15): angka 30 hari dan antrean kerja. Angka keuangan hanya
 * dihitung bila pemanggil berhak (`finance`).
 */
export async function getAdminOverview(opts: { finance: boolean; supplierBalance: boolean }) {
  const today = todayWib();
  const last30 = wibRange(addDays(today, -29), today);
  const thirtyAgo = last30.from;
  const [
    sales,
    customers,
    newCustomers,
    liabilities,
    deposits30,
    waitingDeposits,
    failedOrders,
    attentionOrders,
    reviewDeposits,
    draftProducts,
    pendingPrices,
    openTickets,
    pendingAdjustments,
    pendingRefunds,
    balance,
    payment,
    maintenance,
  ] = await Promise.all([
    opts.finance ? salesByDay(last30.from, last30.to) : Promise.resolve([]),
    db.user.count({ where: { role: "CUSTOMER", status: { not: "DELETED" } } }),
    db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: thirtyAgo } } }),
    opts.finance ? db.wallet.aggregate({ _sum: { balance: true } }) : Promise.resolve(null),
    opts.finance
      ? db.deposit.aggregate({
          where: { status: "PAID", paidAt: { gte: thirtyAgo } },
          _sum: { amount: true },
          _count: true,
        })
      : Promise.resolve(null),
    db.deposit.count({ where: { status: "WAITING_PAYMENT" } }),
    db.order.count({ where: { status: "FAILED", createdAt: { gte: thirtyAgo } } }),
    db.order.count({ where: attentionOrderWhere() }),
    db.deposit.count({ where: { reviewFlag: true } }),
    db.product.count({ where: { status: "DRAFT" } }),
    db.product.count({ where: { pendingSellingPrice: { not: null } } }),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
    db.walletAdjustment.count({ where: { status: "PENDING" } }),
    db.refund.count({ where: { status: "PENDING_APPROVAL" } }),
    opts.supplierBalance ? supplierBalanceLabel() : Promise.resolve(null),
    getPaymentConfig(),
    getMaintenance(),
  ]);
  return {
    today,
    sales,
    customers,
    newCustomers,
    liabilities: liabilities?._sum.balance ?? null,
    deposits30: deposits30 ? { amount: deposits30._sum.amount ?? 0n, count: deposits30._count } : null,
    waitingDeposits,
    failedOrders,
    attentionOrders,
    reviewDeposits,
    draftProducts,
    pendingPrices,
    openTickets,
    pendingAdjustments,
    pendingRefunds,
    balance,
    payment,
    maintenance,
  };
}

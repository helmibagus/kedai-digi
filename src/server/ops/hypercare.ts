import "server-only";
import { attentionOrderWhere } from "@/server/admin/overview";
import { todayWib } from "@/server/admin/metrics";
import { db } from "@/server/db";
import { countCustomers, getLaunchSettings } from "./launch";
import { goNoGo, hypercareDay } from "./launch-rules";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

/**
 * Data halaman Hypercare (PRD §25 Phase 9): status soft launch, cek harian, aktivitas 24 jam,
 * dan keputusan go/no-go peluncuran publik.
 */
export async function getHypercareSnapshot() {
  const since24 = hoursAgo(24);
  const launch = await getLaunchSettings();
  const day = hypercareDay(launch.startedAt, new Date());
  const windowStart = launch.startedAt ? new Date(launch.startedAt) : since24;

  const [
    customers,
    lastReconcile,
    reconcileRuns,
    failedJobs,
    unknownOrders,
    reviewDeposits,
    openTickets,
    pendingRefunds,
    integrationErrors,
    newCustomers,
    orders24,
    deposits24,
  ] = await Promise.all([
    countCustomers(),
    db.jobRun.findFirst({
      where: { job: "wallet-reconcile" },
      orderBy: { startedAt: "desc" },
      select: { status: true, startedAt: true, error: true },
    }),
    db.jobRun.findMany({
      where: { job: "wallet-reconcile", startedAt: { gte: windowStart } },
      select: { status: true, startedAt: true },
    }),
    db.jobRun.findMany({
      where: { status: "FAILED", startedAt: { gte: since24 } },
      orderBy: { startedAt: "desc" },
      take: 5,
      select: { job: true, startedAt: true },
    }),
    db.order.count({ where: attentionOrderWhere() }),
    db.deposit.count({ where: { reviewFlag: true } }),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
    db.refund.count({ where: { status: "PENDING_APPROVAL" } }),
    db.apiLog.groupBy({
      by: ["service"],
      where: { createdAt: { gte: since24 }, OR: [{ statusCode: { gte: 500 } }, { error: { not: null } }] },
      _count: true,
    }),
    db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: since24 } } }),
    db.order.aggregate({ where: { createdAt: { gte: since24 } }, _count: true, _sum: { totalAmount: true } }),
    db.deposit.aggregate({
      where: { status: "PAID", paidAt: { gte: since24 } },
      _count: true,
      _sum: { amount: true },
    }),
  ]);

  const mismatchDays = new Set(
    reconcileRuns.filter((r) => r.status === "FAILED").map((r) => todayWib(r.startedAt)),
  );
  const decision = goNoGo({
    day,
    reconcileMismatchDays: launch.startedAt ? mismatchDays.size : 0,
    unknownOrdersOpen: unknownOrders,
    reviewDepositsOpen: reviewDeposits,
  });
  return {
    launch,
    day,
    decision,
    customers,
    lastReconcile,
    reconcileFresh: lastReconcile ? lastReconcile.startedAt > hoursAgo(26) : false,
    failedJobs,
    unknownOrders,
    reviewDeposits,
    openTickets,
    pendingRefunds,
    integrationErrors: integrationErrors.map((g) => ({ service: g.service, count: g._count })),
    newCustomers,
    orders24: { count: orders24._count, amount: orders24._sum.totalAmount ?? 0n },
    deposits24: { count: deposits24._count, amount: deposits24._sum.amount ?? 0n },
  };
}

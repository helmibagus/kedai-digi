import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

export const PAYMENT_FILTERS = ["ALL", "review", "PAID", "WAITING_PAYMENT", "EXPIRED", "FAILED"] as const;
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number];
export const PAYMENT_PAGE_SIZE = 50;

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

/** Daftar pembayaran untuk Admin → Pembayaran, plus webhook terakhir dan ringkasan 30 hari. */
export async function listAdminPayments(filter: PaymentFilter, page: number) {
  const where: Prisma.PaymentWhereInput =
    filter === "ALL" ? {} : filter === "review" ? { reviewFlag: true } : { status: filter };
  const [items, total, lastWebhook, stats] = await Promise.all([
    db.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAYMENT_PAGE_SIZE,
      take: PAYMENT_PAGE_SIZE,
      select: {
        id: true,
        reference: true,
        provider: true,
        providerReference: true,
        amount: true,
        fee: true,
        status: true,
        reviewFlag: true,
        createdAt: true,
        paidAt: true,
        user: { select: { email: true } },
      },
    }),
    db.payment.count({ where }),
    db.paymentWebhookEvent.findFirst({
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, provider: true },
    }),
    db.payment.aggregate({
      where: { status: "PAID", paidAt: { gte: daysAgo(30) } },
      _sum: { netAmount: true, fee: true },
      _count: true,
    }),
  ]);
  return {
    items,
    total,
    lastWebhook,
    paid30: {
      count: stats._count,
      fee: stats._sum.fee ?? 0n,
      gross: (stats._sum.netAmount ?? 0n) + (stats._sum.fee ?? 0n),
    },
  };
}

import "server-only";
import type { OrderStatus } from "@/generated/prisma/client";
import { activeDiscountBps, getUserLoyalty, levelPricesFor } from "@/server/account/loyalty";
import { listPublicProductsByIds, listRecommendedProducts } from "@/server/catalog/queries";
import { db } from "@/server/db";

const ACTIVE: OrderStatus[] = ["PENDING", "PENDING_PAYMENT", "PROCESSING", "UNKNOWN"];

/** Data beranda akun pelanggan (dashboard): saldo, langkah awal, pesanan, aktivitas, rekomendasi. */
export async function getCustomerHome(userId: string) {
  const now = new Date();
  const [wallet, paidDeposits, openDeposit, orderCount, spent, activeOrders, recentOrders, recentTx, bought, loyalty] =
    await Promise.all([
      db.wallet.findUnique({ where: { userId }, select: { id: true, balance: true, status: true } }),
      db.deposit.count({ where: { userId, status: "PAID" } }),
      db.deposit.findFirst({
        where: { userId, status: "WAITING_PAYMENT", payment: { expiresAt: { gt: now } } },
        orderBy: { createdAt: "desc" },
        select: { id: true, amount: true, payment: { select: { amount: true, expiresAt: true } } },
      }),
      db.order.count({ where: { userId } }),
      db.order.aggregate({
        where: { userId, status: { in: ["COMPLETED", "PARTIAL"] } },
        _sum: { totalAmount: true, discountAmount: true },
        _count: true,
      }),
      db.order.findMany({
        where: { userId, status: { in: ACTIVE } },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: { orderNumber: true, status: true, createdAt: true, items: { select: { productName: true }, take: 1 } },
      }),
      db.order.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          orderNumber: true,
          status: true,
          totalAmount: true,
          createdAt: true,
          items: {
            take: 1,
            select: {
              productName: true,
              quantity: true,
              product: { select: { category: { select: { name: true } } } },
            },
          },
        },
      }),
      db.walletTransaction.findMany({
        where: { wallet: { userId } },
        orderBy: { createdAt: "desc" },
        take: 4,
        select: { id: true, type: true, direction: true, amount: true, createdAt: true },
      }),
      db.orderItem.findMany({
        where: { order: { userId }, status: { in: ["COMPLETED", "PARTIAL", "PROCESSING"] } },
        orderBy: { createdAt: "desc" },
        select: { productId: true, product: { select: { categoryId: true } } },
        distinct: ["productId"],
        take: 50,
      }),
      getUserLoyalty(userId),
    ]);
  const recommendations = await listRecommendedProducts({
    categoryIds: [...new Set(bought.map((b) => b.product.categoryId).filter((c): c is string => Boolean(c)))],
    excludeIds: bought.map((b) => b.productId),
  });
  const rebuy = await listPublicProductsByIds(bought.slice(0, 4).map((b) => b.productId));
  const levelPrices = await levelPricesFor([...rebuy, ...recommendations], activeDiscountBps(loyalty));
  return {
    balance: wallet?.balance ?? 0n,
    walletFrozen: wallet?.status === "FROZEN",
    openDeposit: openDeposit?.payment
      ? { id: openDeposit.id, amount: openDeposit.payment.amount, expiresAt: openDeposit.payment.expiresAt }
      : null,
    milestones: { firstDeposit: paidDeposits > 0, firstOrder: orderCount > 0 },
    stats: {
      orders: orderCount,
      completed: spent._count,
      spent: spent._sum.totalAmount ?? 0n,
      saved: spent._sum.discountAmount ?? 0n,
    },
    activeOrders,
    recentOrders,
    recentTx,
    recommendations,
    rebuy,
    levelPrices,
    loyalty,
  };
}

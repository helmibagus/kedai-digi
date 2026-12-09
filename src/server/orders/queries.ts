import "server-only";
import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

export const ORDER_PAGE_SIZE = 20;

/** Kelompok status untuk filter "Pesanan saya". */
export const ORDER_GROUPS = {
  bayar: ["PENDING_PAYMENT"],
  proses: ["PENDING", "PROCESSING", "UNKNOWN"],
  selesai: ["COMPLETED", "PARTIAL"],
  gagal: ["FAILED", "REFUNDED", "CANCELLED"],
} as const satisfies Record<string, readonly OrderStatus[]>;
export type OrderGroup = keyof typeof ORDER_GROUPS;

export async function listUserOrders(userId: string, page: number, group?: OrderGroup) {
  const p = Math.max(1, Math.min(page, 500));
  const where = { userId, ...(group ? { status: { in: [...ORDER_GROUPS[group]] } } : {}) };
  const [items, total, byStatus] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (p - 1) * ORDER_PAGE_SIZE,
      take: ORDER_PAGE_SIZE,
      select: {
        orderNumber: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        discountAmount: true,
        createdAt: true,
        items: {
          select: { productName: true, quantity: true, product: { select: { category: { select: { name: true } } } } },
          take: 1,
        },
      },
    }),
    db.order.count({ where }),
    db.order.groupBy({ by: ["status"], where: { userId }, _count: true }),
  ]);
  const counts = { semua: 0, bayar: 0, proses: 0, selesai: 0, gagal: 0 };
  for (const row of byStatus) {
    counts.semua += row._count;
    for (const [g, statuses] of Object.entries(ORDER_GROUPS) as [OrderGroup, readonly OrderStatus[]][]) {
      if (statuses.includes(row.status)) counts[g] += row._count;
    }
  }
  return { items, total, counts, page: p, pageCount: Math.max(1, Math.ceil(total / ORDER_PAGE_SIZE)) };
}

const detailSelect = {
  id: true,
  orderNumber: true,
  userId: true,
  status: true,
  paymentMethod: true,
  totalAmount: true,
  loyaltyLevel: true,
  discountAmount: true,
  payment: {
    select: {
      status: true,
      reference: true,
      amount: true,
      uniqueCode: true,
      qrString: true,
      expiresAt: true,
      deposit: { select: { id: true, status: true } },
    },
  },
  createdAt: true,
  completedAt: true,
  invoice: {
    select: { invoiceNumber: true, issuedAt: true, subtotal: true, discountAmount: true, taxAmount: true, total: true },
  },
  statusHistory: { orderBy: { createdAt: "asc" }, select: { toStatus: true, note: true, createdAt: true } },
  items: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      productName: true,
      quantity: true,
      unitPrice: true,
      listUnitPrice: true,
      status: true,
      remains: true,
      supplierStatus: true,
      product: { select: { slug: true, category: { select: { name: true } } } },
      deliveryPayload: { select: { maskedHint: true, purgedAt: true, deliveryType: true } },
      refunds: { where: { status: "COMPLETED" }, select: { amount: true, reason: true, createdAt: true } },
    },
  },
} satisfies Prisma.OrderSelect;

export async function getUserOrder(userId: string, orderNumber: string) {
  return db.order.findFirst({ where: { orderNumber, userId }, select: detailSelect });
}

// ─────────────── Admin ───────────────

export const ADMIN_ORDER_FILTERS = [
  "attention",
  "refund",
  "ALL",
  "PROCESSING",
  "UNKNOWN",
  "COMPLETED",
  "PARTIAL",
  "FAILED",
] as const;
export type AdminOrderFilter = (typeof ADMIN_ORDER_FILTERS)[number];

export async function listAdminOrders(filter: AdminOrderFilter, page: number, q?: string) {
  const term = q?.trim().slice(0, 100);
  const byFilter: Prisma.OrderWhereInput =
    filter === "ALL"
      ? {}
      : filter === "attention"
        ? { OR: [{ status: "UNKNOWN" }, { status: "PROCESSING", createdAt: { lt: minutesAgo(30) } }] }
        : filter === "refund"
          ? { items: { some: { refunds: { some: { status: "PENDING_APPROVAL" } } } } }
          : { status: filter as OrderStatus };
  const where: Prisma.OrderWhereInput = term
    ? /^KD-/i.test(term)
      ? { orderNumber: term.toUpperCase() }
      : { user: { email: { contains: term.toLowerCase() } } }
    : byFilter;
  const size = 50;
  const p = Math.max(1, Math.min(page, 500));
  const [items, total, attention] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (p - 1) * size,
      take: size,
      select: {
        orderNumber: true,
        status: true,
        totalAmount: true,
        createdAt: true,
        user: { select: { email: true } },
        items: { select: { productName: true, quantity: true, supplierCost: true }, take: 1 },
      },
    }),
    db.order.count({ where }),
    db.order.count({
      where: { OR: [{ status: "UNKNOWN" }, { status: "PROCESSING", createdAt: { lt: minutesAgo(30) } }] },
    }),
  ]);
  return { items, total, attention, page: p, pageCount: Math.max(1, Math.ceil(total / size)) };
}

export async function getAdminOrder(orderNumber: string) {
  return db.order.findUnique({
    where: { orderNumber },
    select: {
      ...detailSelect,
      user: { select: { id: true, email: true } },
      items: {
        orderBy: { createdAt: "asc" },
        select: {
          ...detailSelect.items.select,
          supplierCost: true,
          supplierOrderId: true,
          supplierOrders: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              status: true,
              externalOrderId: true,
              attempts: true,
              lastCheckedAt: true,
              lastResponse: true,
              supplier: { select: { code: true, name: true } },
            },
          },
          refunds: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              amount: true,
              reason: true,
              type: true,
              status: true,
              createdAt: true,
              referenceKey: true,
              requestedById: true,
              requestedBy: { select: { email: true } },
            },
          },
          deliveryPayload: {
            select: {
              id: true,
              maskedHint: true,
              purgedAt: true,
              deliveryType: true,
              _count: { select: { accessLogs: true } },
            },
          },
        },
      },
    },
  });
}

function minutesAgo(n: number): Date {
  return new Date(Date.now() - n * 60_000);
}

/** 20 pesanan terakhir pelanggan, untuk pilihan "pesanan terkait" saat membuat tiket. */
export function listRecentOrdersForTicket(userId: string) {
  return db.order.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { orderNumber: true, items: { select: { productName: true }, take: 1 } },
  });
}

/** Nomor pesanan supplier dari item milik pelanggan (null bila bukan miliknya / belum ada). */
export async function findSupplierOrderForUserItem(input: {
  userId: string;
  orderNumber: string;
  itemId: string;
}) {
  const item = await db.orderItem.findFirst({
    where: { id: input.itemId, order: { orderNumber: input.orderNumber, userId: input.userId } },
    select: {
      supplierOrders: {
        where: { externalOrderId: { not: null } },
        take: 1,
        select: { externalOrderId: true, supplier: { select: { code: true } } },
      },
    },
  });
  return item?.supplierOrders[0] ?? null;
}

/** Nomor pesanan dari id item (untuk redirect admin). */
export async function orderNumberOfItem(itemId: string): Promise<string | null> {
  const item = await db.orderItem.findUnique({
    where: { id: itemId },
    select: { order: { select: { orderNumber: true } } },
  });
  return item?.order.orderNumber ?? null;
}

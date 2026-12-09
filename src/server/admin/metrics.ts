import "server-only";
import { db } from "@/server/db";

/**
 * Angka penjualan untuk dashboard & laporan (PRD 15).
 *
 * - Penjualan kotor = Σ harga × jumlah pesanan yang dibuat dalam periode.
 * - Refund = refund COMPLETED atas item pesanan periode itu (ke saldo pelanggan).
 * - Penjualan bersih = kotor − refund.
 * - Modal: item gagal = 0 (supplier tidak menagih), item sebagian = proporsional unit
 *   terkirim, item lain (selesai/diproses/tidak pasti) = modal penuh (konservatif).
 * - Laba kotor = bersih − modal.
 * Tanggal dikelompokkan per hari WIB.
 */
export type SalesRow = {
  day: string;
  orders: number;
  gross: bigint;
  refunded: bigint;
  net: bigint;
  cost: bigint;
  profit: bigint;
};

type RawRow = {
  day: string;
  orders: bigint;
  gross: bigint | null;
  refunded: bigint | null;
  cost: bigint | null;
};

export async function salesByDay(from: Date, to: Date): Promise<SalesRow[]> {
  const rows = await db.$queryRaw<RawRow[]>`
    WITH items AS (
      SELECT oi."orderId",
             o."createdAt",
             oi."status"::text AS status,
             oi."quantity",
             oi."unitPrice",
             oi."supplierCost",
             COALESCE(oi."remains", 0) AS remains,
             COALESCE((SELECT SUM(r."amount") FROM "Refund" r
                       WHERE r."orderItemId" = oi."id" AND r."status" = 'COMPLETED'), 0) AS refunded
      FROM "OrderItem" oi
      JOIN "Order" o ON o."id" = oi."orderId"
      WHERE o."createdAt" >= ${from} AND o."createdAt" < ${to}
    )
    SELECT to_char(("createdAt" AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS day,
           COUNT(DISTINCT "orderId")::bigint AS orders,
           SUM("unitPrice" * "quantity")::bigint AS gross,
           SUM(refunded)::bigint AS refunded,
           SUM(CASE
                 WHEN status IN ('FAILED', 'CANCELLED', 'REFUNDED') THEN 0
                 WHEN status = 'PARTIAL' THEN ("supplierCost" * GREATEST("quantity" - remains, 0)) / GREATEST("quantity", 1)
                 ELSE "supplierCost"
               END)::bigint AS cost
    FROM items
    GROUP BY 1
    ORDER BY 1`;
  return rows.map((r) => {
    const gross = r.gross ?? 0n;
    const refunded = r.refunded ?? 0n;
    const cost = r.cost ?? 0n;
    const net = gross - refunded;
    return { day: r.day, orders: Number(r.orders), gross, refunded, net, cost, profit: net - cost };
  });
}

export function sumSales(rows: SalesRow[]): Omit<SalesRow, "day"> {
  return rows.reduce(
    (a, r) => ({
      orders: a.orders + r.orders,
      gross: a.gross + r.gross,
      refunded: a.refunded + r.refunded,
      net: a.net + r.net,
      cost: a.cost + r.cost,
      profit: a.profit + r.profit,
    }),
    { orders: 0, gross: 0n, refunded: 0n, net: 0n, cost: 0n, profit: 0n },
  );
}

export async function depositsByDay(from: Date, to: Date) {
  const rows = await db.$queryRaw<Array<{ day: string; count: bigint; amount: bigint | null }>>`
    SELECT to_char(("paidAt" AT TIME ZONE 'Asia/Jakarta')::date, 'YYYY-MM-DD') AS day,
           COUNT(*)::bigint AS count, SUM("amount")::bigint AS amount
    FROM "Deposit"
    WHERE "status" = 'PAID' AND "paidAt" >= ${from} AND "paidAt" < ${to}
    GROUP BY 1 ORDER BY 1`;
  return rows.map((r) => ({ day: r.day, count: Number(r.count), amount: r.amount ?? 0n }));
}

export async function topProducts(from: Date, to: Date, take = 10) {
  const rows = await db.$queryRaw<Array<{ name: string; qty: bigint; revenue: bigint | null }>>`
    SELECT oi."productName" AS name, SUM(oi."quantity")::bigint AS qty,
           SUM(oi."unitPrice" * oi."quantity")::bigint AS revenue
    FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
    WHERE o."createdAt" >= ${from} AND o."createdAt" < ${to}
      AND oi."status" NOT IN ('FAILED', 'CANCELLED', 'REFUNDED')
    GROUP BY 1 ORDER BY revenue DESC NULLS LAST LIMIT ${take}`;
  return rows.map((r) => ({ name: r.name, qty: Number(r.qty), revenue: r.revenue ?? 0n }));
}

export async function ticketStats(from: Date, to: Date) {
  const rows = await db.$queryRaw<
    Array<{ category: string; count: bigint; avg_first_h: number | null; avg_resolve_h: number | null }>
  >`
    SELECT "category"::text AS category, COUNT(*)::bigint AS count,
           AVG(EXTRACT(EPOCH FROM ("firstResponseAt" - "createdAt")) / 3600)::float8 AS avg_first_h,
           AVG(EXTRACT(EPOCH FROM ("resolvedAt" - "createdAt")) / 3600)::float8 AS avg_resolve_h
    FROM "SupportTicket"
    WHERE "createdAt" >= ${from} AND "createdAt" < ${to}
    GROUP BY 1 ORDER BY 2 DESC`;
  return rows.map((r) => ({
    category: r.category,
    count: Number(r.count),
    avgFirstHours: r.avg_first_h,
    avgResolveHours: r.avg_resolve_h,
  }));
}

/** Rentang tanggal WIB: [awal hari `from`, awal hari setelah `to`). */
export function wibRange(fromDay: string, toDay: string): { from: Date; to: Date } {
  const from = new Date(`${fromDay}T00:00:00+07:00`);
  const to = new Date(new Date(`${toDay}T00:00:00+07:00`).getTime() + 86400_000);
  return { from, to };
}

/** Tanggal WIB hari ini, YYYY-MM-DD. */
export function todayWib(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
}

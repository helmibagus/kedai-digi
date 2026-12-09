import "server-only";
import { db } from "@/server/db";

/** Nama layanan supplier di ApiLog (lihat supplier/registry.ts). */
const SUPPLIER_SERVICE = "hstockplus";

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

/** Persen satu desimal, null bila penyebut 0. */
export function ratePct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

/**
 * Metrik operasional PRD §24 untuk satu periode: tingkat sukses pembayaran, biaya
 * gateway, konversi pelanggan baru, tingkat galat API supplier, dan saldo belum terpakai.
 */
export async function operationalMetrics(from: Date, to: Date) {
  const [payments, fees, newCustomers, convertedCustomers, supplierCalls, supplierErrors, liabilities] =
    await Promise.all([
      db.payment.groupBy({ by: ["status"], where: { createdAt: { gte: from, lt: to } }, _count: true }),
      db.payment.aggregate({
        where: { status: "PAID", paidAt: { gte: from, lt: to } },
        _sum: { fee: true },
      }),
      db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: from, lt: to } } }),
      db.user.count({
        where: { role: "CUSTOMER", createdAt: { gte: from, lt: to }, orders: { some: {} } },
      }),
      db.apiLog.count({ where: { service: SUPPLIER_SERVICE, createdAt: { gte: from, lt: to } } }),
      db.apiLog.count({
        where: {
          service: SUPPLIER_SERVICE,
          createdAt: { gte: from, lt: to },
          OR: [{ error: { not: null } }, { statusCode: { gte: 500 } }],
        },
      }),
      db.wallet.aggregate({ _sum: { balance: true } }),
    ]);
  const count = (s: string) => payments.find((p) => p.status === s)?._count ?? 0;
  const paid = count("PAID");
  const failed = count("FAILED") + count("EXPIRED");
  const finished = paid + failed;
  return {
    payments: {
      paid,
      failed,
      open: count("PENDING") + count("WAITING_PAYMENT"),
      successRate: ratePct(paid, finished),
      failureRate: ratePct(failed, finished),
      fees: fees._sum.fee ?? 0n,
    },
    conversion: {
      newCustomers,
      converted: convertedCustomers,
      rate: ratePct(convertedCustomers, newCustomers),
    },
    supplier: {
      calls: supplierCalls,
      errors: supplierErrors,
      failureRate: ratePct(supplierErrors, supplierCalls),
    },
    unusedBalance: liabilities._sum.balance ?? 0n,
  };
}

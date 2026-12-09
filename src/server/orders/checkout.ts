import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { publicWhere } from "@/server/catalog/queries";
import { db } from "@/server/db";
import { getLogger } from "@/server/observability/logger";
import { getMaintenance } from "@/server/ops/settings";
import { getSupplierAdapterByCode } from "@/server/supplier/registry";
import { InsufficientBalanceError, postToWallet, WalletFrozenError } from "@/server/wallet/ledger";
import { invoiceNumberFor, newOrderNumber } from "./rules";

const log = getLogger({ module: "checkout" });

/** Batas atas jumlah per pesanan, apa pun kata supplier. */
export const MAX_QTY_PER_ORDER = 50;

export type CheckoutQuote = {
  productId: string;
  slug: string;
  name: string;
  categoryName: string | null;
  unitPrice: bigint;
  minQty: number;
  maxQty: number;
  supplierProductId: string;
  supplierId: string;
  supplierCode: string;
  externalId: string;
  costIdr: bigint;
};

export type QuoteProblem = "not_found" | "unavailable" | "price_review";

/**
 * Data produk untuk checkout, dicek ulang di server (PRD 9.1): produk tampil, punya
 * sumber supplier yang tersedia, dan harga jual tidak di bawah modal (harga sedang
 * menunggu persetujuan → pembelian ditahan, bukan dijual rugi).
 */
export async function getCheckoutQuote(slug: string): Promise<CheckoutQuote | QuoteProblem> {
  const p = await db.product.findFirst({
    where: { AND: [publicWhere, { slug }] },
    select: {
      id: true,
      slug: true,
      name: true,
      sellingPrice: true,
      minQty: true,
      maxQty: true,
      pendingSellingPrice: true,
      category: { select: { name: true } },
      supplierProducts: {
        where: { isAvailable: true },
        orderBy: { costIdr: "asc" },
        take: 1,
        select: {
          id: true,
          externalId: true,
          costIdr: true,
          minQty: true,
          maxQty: true,
          supplier: { select: { id: true, code: true, isActive: true } },
        },
      },
    },
  });
  if (!p) return "not_found";
  const sp = p.supplierProducts[0];
  if (!sp || !sp.supplier.isActive || sp.costIdr === null) return "unavailable";
  if (sp.costIdr > p.sellingPrice || p.pendingSellingPrice !== null) return "price_review";
  const minQty = Math.max(1, p.minQty, sp.minQty ?? 1);
  const maxQty = Math.min(MAX_QTY_PER_ORDER, Math.max(p.maxQty, minQty), sp.maxQty ?? MAX_QTY_PER_ORDER);
  if (maxQty < minQty) return "unavailable";
  return {
    productId: p.id,
    slug: p.slug,
    name: p.name,
    categoryName: p.category?.name ?? null,
    unitPrice: p.sellingPrice,
    minQty,
    maxQty,
    supplierProductId: sp.id,
    supplierId: sp.supplier.id,
    supplierCode: sp.supplier.code,
    externalId: sp.externalId,
    costIdr: sp.costIdr,
  };
}

export type PlaceOrderResult =
  | { ok: true; orderNumber: string; orderId: string; supplierOrderId: string | null; reused: boolean }
  | { ok: false; code: "insufficient_balance"; shortBy: bigint }
  | {
      ok: false;
      code: "frozen" | "out_of_stock" | "unavailable" | "price_changed" | "invalid_quantity" | "maintenance";
    };

/**
 * Buat pesanan berbayar saldo dalam SATU transaksi: Order + OrderItem (snapshot harga &
 * modal) + Invoice + debit ledger PURCHASE + SupplierOrder QUEUED. Pengiriman ke supplier
 * terjadi sesudahnya (fulfillment.submitSupplierOrder) agar request lambat ke supplier
 * tidak menahan kunci saldo.
 *
 * `idempotencyKey` (dari form) membuat klik ganda / kirim ulang mengembalikan pesanan yang
 * sama tanpa memotong saldo dua kali.
 */
export async function placeWalletOrder(input: {
  userId: string;
  slug: string;
  quantity: number;
  /** Harga per item yang dilihat pelanggan; beda dengan harga sekarang → tolak. */
  expectedUnitPrice: bigint;
  idempotencyKey: string;
}): Promise<PlaceOrderResult> {
  const existing = await db.order.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    select: { id: true, orderNumber: true, userId: true },
  });
  if (existing && existing.userId === input.userId)
    return {
      ok: true,
      orderNumber: existing.orderNumber,
      orderId: existing.id,
      supplierOrderId: null,
      reused: true,
    };
  if (existing) return { ok: false, code: "unavailable" };
  if ((await getMaintenance()).enabled) return { ok: false, code: "maintenance" };

  const quote = await getCheckoutQuote(input.slug);
  if (typeof quote === "string")
    return { ok: false, code: quote === "price_review" ? "price_changed" : "unavailable" };
  if (quote.unitPrice !== input.expectedUnitPrice) return { ok: false, code: "price_changed" };
  if (!Number.isInteger(input.quantity) || input.quantity < quote.minQty || input.quantity > quote.maxQty)
    return { ok: false, code: "invalid_quantity" };

  // Stok realtime (bila supplier mendukung). Gagal cek stok tidak menghentikan pembelian:
  // supplier tetap menolak bila habis, dan saldo otomatis dikembalikan.
  const adapter = getSupplierAdapterByCode(quote.supplierCode);
  if (!adapter?.placeOrder) return { ok: false, code: "unavailable" };
  if (adapter.getStock) {
    try {
      const live = await adapter.getStock(quote.externalId);
      if (!live.available || live.stock < input.quantity) return { ok: false, code: "out_of_stock" };
    } catch (error) {
      log.warn({ err: error, slug: input.slug }, "cek stok gagal, lanjut checkout");
    }
  }

  const total = quote.unitPrice * BigInt(input.quantity);
  const orderNumber = newOrderNumber();
  try {
    const created = await db.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber,
          userId: input.userId,
          status: "PROCESSING",
          paymentMethod: "WALLET",
          totalAmount: total,
          idempotencyKey: input.idempotencyKey,
        },
      });
      const item = await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId: quote.productId,
          supplierProductId: quote.supplierProductId,
          productName: quote.name.slice(0, 200),
          quantity: input.quantity,
          unitPrice: quote.unitPrice,
          supplierCost: quote.costIdr * BigInt(input.quantity),
          status: "PROCESSING",
        },
      });
      // Debit saldo; melempar InsufficientBalanceError/WalletFrozenError → seluruh transaksi batal.
      await postToWallet(tx, {
        userId: input.userId,
        type: "PURCHASE",
        direction: "DEBIT",
        amount: total,
        referenceType: "Order",
        referenceId: order.id,
        note: `Pembelian ${orderNumber}`,
      });
      const so = await tx.supplierOrder.create({
        data: { supplierId: quote.supplierId, orderItemId: item.id, status: "QUEUED" },
      });
      await tx.invoice.create({
        data: { invoiceNumber: invoiceNumberFor(orderNumber), orderId: order.id, subtotal: total, total },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          toStatus: "PROCESSING",
          note: "Dibayar dengan saldo",
          actorId: input.userId,
        },
      });
      return { orderId: order.id, supplierOrderId: so.id };
    });
    return { ok: true, orderNumber, ...created, reused: false };
  } catch (error) {
    if (error instanceof InsufficientBalanceError)
      return { ok: false, code: "insufficient_balance", shortBy: error.amount - error.balance };
    if (error instanceof WalletFrozenError) return { ok: false, code: "frozen" };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const again = await db.order.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (again?.userId === input.userId)
        return {
          ok: true,
          orderNumber: again.orderNumber,
          orderId: again.id,
          supplierOrderId: null,
          reused: true,
        };
    }
    throw error;
  }
}

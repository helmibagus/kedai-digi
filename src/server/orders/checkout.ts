import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { activeDiscountBps, getUserLoyalty } from "@/server/account/loyalty";
import { publicWhere } from "@/server/catalog/queries";
import { getPricingConfig } from "@/server/catalog/settings";
import { db } from "@/server/db";
import { getLogger } from "@/server/observability/logger";
import { getMaintenance } from "@/server/ops/settings";
import { getSupplierAdapterByCode } from "@/server/supplier/registry";
import { InsufficientBalanceError, postToWallet, WalletFrozenError } from "@/server/wallet/ledger";
import { levelUnitPrice } from "@/shared/loyalty";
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

export type UserPrice = {
  /** Harga normal per item. */
  listUnitPrice: bigint;
  /** Harga per item untuk pembeli ini (setelah potongan level). */
  unitPrice: bigint;
  level: number;
  levelName: string;
  discountBps: number;
};

/**
 * Harga per item untuk pembeli tertentu: harga normal dikurangi potongan levelnya, tidak
 * pernah di bawah modal + margin minimum (pengaturan harga).
 */
export async function priceForUser(quote: Pick<CheckoutQuote, "unitPrice" | "costIdr">, userId: string): Promise<UserPrice> {
  const [loyalty, pricing] = await Promise.all([getUserLoyalty(userId), getPricingConfig()]);
  const discountBps = activeDiscountBps(loyalty);
  const unitPrice = levelUnitPrice(quote.unitPrice, discountBps, quote.costIdr + pricing.minMargin);
  return {
    listUnitPrice: quote.unitPrice,
    unitPrice,
    level: unitPrice < quote.unitPrice ? loyalty.current.level : 0,
    levelName: loyalty.current.name,
    discountBps,
  };
}

export type PreparedOrder = {
  quote: CheckoutQuote;
  price: UserPrice;
  quantity: number;
  subtotal: bigint;
  total: bigint;
  discount: bigint;
};

export type PrepareProblem = "unavailable" | "price_changed" | "invalid_quantity" | "out_of_stock" | "maintenance";

/**
 * Pemeriksaan bersama sebelum pesanan dibuat (bayar saldo maupun QRIS langsung): maintenance,
 * produk masih dijual, harga yang dilihat pelanggan sama dengan harga server (termasuk
 * potongan level), jumlah dalam batas, dan stok realtime bila supplier mendukung.
 */
export async function prepareOrder(input: {
  userId: string;
  slug: string;
  quantity: number;
  expectedUnitPrice: bigint;
  expectedPaidUnitPrice?: bigint;
}): Promise<PreparedOrder | PrepareProblem> {
  if ((await getMaintenance()).enabled) return "maintenance";
  const quote = await getCheckoutQuote(input.slug);
  if (typeof quote === "string") return quote === "price_review" ? "price_changed" : "unavailable";
  if (quote.unitPrice !== input.expectedUnitPrice) return "price_changed";
  const price = await priceForUser(quote, input.userId);
  if (input.expectedPaidUnitPrice !== undefined && price.unitPrice !== input.expectedPaidUnitPrice)
    return "price_changed";
  if (!Number.isInteger(input.quantity) || input.quantity < quote.minQty || input.quantity > quote.maxQty)
    return "invalid_quantity";

  // Stok realtime (bila supplier mendukung). Gagal cek stok tidak menghentikan pembelian:
  // supplier tetap menolak bila habis, dan dana otomatis dikembalikan ke saldo.
  const adapter = getSupplierAdapterByCode(quote.supplierCode);
  if (!adapter?.placeOrder) return "unavailable";
  if (adapter.getStock) {
    try {
      const live = await adapter.getStock(quote.externalId);
      if (!live.available || live.stock < input.quantity) return "out_of_stock";
    } catch (error) {
      log.warn({ err: error, slug: input.slug }, "cek stok gagal, lanjut checkout");
    }
  }
  const qty = BigInt(input.quantity);
  const subtotal = quote.unitPrice * qty;
  const total = price.unitPrice * qty;
  return { quote, price, quantity: input.quantity, subtotal, total, discount: subtotal - total };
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
  /** Harga normal per item yang dilihat pelanggan; beda dengan harga sekarang → tolak. */
  expectedUnitPrice: bigint;
  /**
   * Harga per item setelah potongan level yang dilihat pelanggan. Bila diisi dan berbeda
   * dengan perhitungan server saat ini → tolak, supaya yang dibayar sama dengan yang dilihat.
   */
  expectedPaidUnitPrice?: bigint;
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

  const prepared = await prepareOrder(input);
  if (typeof prepared === "string") return { ok: false, code: prepared };
  const { quote, price, subtotal, total, discount } = prepared;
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
          loyaltyLevel: price.level,
          discountAmount: discount,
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
          unitPrice: price.unitPrice,
          listUnitPrice: discount > 0n ? quote.unitPrice : null,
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
        data: {
          invoiceNumber: invoiceNumberFor(orderNumber),
          orderId: order.id,
          subtotal,
          discountAmount: discount,
          total,
        },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          toStatus: "PROCESSING",
          note: discount > 0n ? `Dibayar dengan saldo, potongan level ${price.level}` : "Dibayar dengan saldo",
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

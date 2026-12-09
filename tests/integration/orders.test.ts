import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { SupplierAdapter, SupplierOrderStatus } from "@/server/supplier/types";

const url = process.env.TEST_DATABASE_URL;

/** Supplier yang bisa diatur per test lewat `behaviour`. */
const behaviour: {
  place: "ok" | "reject" | "timeout";
  status: (qty: number) => SupplierOrderStatus;
  stock: number;
} = {
  place: "ok",
  status: (qty) => ({
    state: "completed",
    rawStatus: "Completed",
    remains: 0,
    accounts: Array.from({ length: qty }, (_, i) => `user${i}@mail.test:Sangat-Rahasia-${i}`),
    files: [],
  }),
  stock: 100,
};
const placed = new Map<string, number>();
let seq = 1000;

vi.mock("@/server/supplier/registry", async () => {
  const { SupplierError } = await import("@/server/supplier/types");
  const adapter: SupplierAdapter = {
    code: "itest",
    name: "Integration supplier",
    baseUrl: "test://",
    currency: "IDR",
    listCatalog: async () => ({ items: [], nextCursor: null }),
    getBalance: async () => ({ amount: "0", currency: "IDR" }),
    getStock: async () => ({ stock: behaviour.stock, available: behaviour.stock > 0 }),
    placeOrder: async ({ quantity }) => {
      if (behaviour.place === "reject")
        throw new SupplierError("Insufficient balance", { retryable: false, code: "API_ERROR" });
      if (behaviour.place === "timeout")
        throw new SupplierError("hasil tidak pasti", { retryable: false, code: "UNKNOWN_OUTCOME" });
      const id = String(++seq);
      placed.set(id, quantity);
      return { externalOrderId: id, charge: "1.0" };
    },
    getOrderStatus: async (id) => behaviour.status(placed.get(id) ?? 1),
  };
  return {
    getSupplierAdapter: () => adapter,
    getSupplierAdapterByCode: (code: string) => (code === "itest" ? adapter : null),
  };
});

describe.skipIf(!url)("orders (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let checkout: typeof import("@/server/orders/checkout");
  let fulfillment: typeof import("@/server/orders/fulfillment");
  let delivery: typeof import("@/server/orders/delivery");
  let ledger: typeof import("@/server/wallet/ledger");
  let slug: string;

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
    ({ db } = await import("@/server/db"));
    checkout = await import("@/server/orders/checkout");
    fulfillment = await import("@/server/orders/fulfillment");
    delivery = await import("@/server/orders/delivery");
    ledger = await import("@/server/wallet/ledger");

    const supplier = await db.supplier.upsert({
      where: { code: "itest" },
      create: { code: "itest", name: "ITest", baseUrl: "test://" },
      update: {},
    });
    slug = `produk-uji-${randomUUID().slice(0, 8)}`;
    const product = await db.product.create({
      data: {
        slug,
        name: "Gmail USA",
        sellingPrice: 10_000n,
        status: "APPROVED",
        deliveryType: "CREDENTIAL",
        minQty: 1,
        maxQty: 10,
      },
    });
    await db.supplierProduct.create({
      data: {
        supplierId: supplier.id,
        externalId: `ext-${randomUUID().slice(0, 8)}`,
        productId: product.id,
        rawName: "Gmail",
        supplierPrice: "0.4",
        supplierCurrency: "USD",
        costIdr: 7_500n,
        isAvailable: true,
        maxQty: 10,
      },
    });
  });

  const customer = async (balance: bigint) => {
    const u = await db.user.create({ data: { email: `o-${randomUUID()}@test.local`, role: "CUSTOMER" } });
    if (balance > 0n)
      await db.$transaction((tx) =>
        ledger.postToWallet(tx, {
          userId: u.id,
          type: "ADJUSTMENT",
          direction: "CREDIT",
          amount: balance,
          referenceType: "Test",
          referenceId: randomUUID(),
        }),
      );
    return u;
  };
  const balanceOf = async (userId: string) =>
    (await db.wallet.findUnique({ where: { userId } }))?.balance ?? 0n;
  const order = (orderNumber: string) =>
    db.order.findUniqueOrThrow({
      where: { orderNumber },
      include: { items: { include: { deliveryPayload: true, refunds: true } }, invoice: true },
    });
  const place = (userId: string, quantity = 1, key = randomUUID()) =>
    checkout.placeWalletOrder({ userId, slug, quantity, expectedUnitPrice: 10_000n, idempotencyKey: key });

  it("debits once, delivers encrypted data and logs every reveal", async () => {
    behaviour.place = "ok";
    const u = await customer(50_000n);
    const key = randomUUID();
    const r = await place(u.id, 2, key);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const again = await place(u.id, 2, key);
    expect(again).toMatchObject({ ok: true, orderNumber: r.orderNumber, reused: true });
    expect(await balanceOf(u.id)).toBe(30_000n);

    await fulfillment.processNewOrder(r.supplierOrderId!, { waitMs: 1 });
    const o = await order(r.orderNumber);
    expect(o.status).toBe("COMPLETED");
    expect(o.invoice?.total).toBe(20_000n);
    const item = o.items[0]!;
    expect(item.supplierCost).toBe(15_000n);
    expect(item.deliveryPayload?.ciphertext).toBeTruthy();
    expect(item.deliveryPayload!.ciphertext!).not.toContain("Sangat-Rahasia");
    expect(item.deliveryPayload?.maskedHint).toBe("2 akun");

    const data = await delivery.revealDelivery({ orderItemId: item.id, viewerId: u.id, mode: "owner" });
    expect(data.accounts).toEqual(["user0@mail.test:Sangat-Rahasia-0", "user1@mail.test:Sangat-Rahasia-1"]);
    const stranger = await customer(0n);
    await expect(
      delivery.revealDelivery({ orderItemId: item.id, viewerId: stranger.id, mode: "owner" }),
    ).rejects.toThrow(/Tidak diizinkan/);
    expect(await db.deliveryAccessLog.count({ where: { deliveryPayloadId: item.deliveryPayload!.id } })).toBe(
      1,
    );
    // Ringkasan status yang disimpan tidak berisi data akun.
    const so = await db.supplierOrder.findFirstOrThrow({ where: { orderItemId: item.id } });
    expect(JSON.stringify(so.lastResponse)).not.toContain("Sangat-Rahasia");
  });

  it("refuses when the balance is short and never goes negative under concurrency", async () => {
    const poor = await customer(5_000n);
    expect(await place(poor.id)).toMatchObject({ ok: false, code: "insufficient_balance", shortBy: 5_000n });

    const u = await customer(20_000n);
    const results = await Promise.all(Array.from({ length: 5 }, () => place(u.id)));
    expect(results.filter((x) => x.ok)).toHaveLength(2);
    expect(await balanceOf(u.id)).toBe(0n);
  });

  it("fully refunds when the supplier rejects the order", async () => {
    behaviour.place = "reject";
    const u = await customer(10_000n);
    const r = await place(u.id);
    if (!r.ok) throw new Error("place failed");
    expect(await fulfillment.processNewOrder(r.supplierOrderId!)).toBe("failed");
    const o = await order(r.orderNumber);
    expect(o.status).toBe("FAILED");
    expect(o.items[0]!.refunds).toHaveLength(1);
    expect(await balanceOf(u.id)).toBe(10_000n);
    // Diproses ulang (mis. cron) tidak mengirim atau merefund dua kali.
    expect(await fulfillment.submitSupplierOrder(r.supplierOrderId!)).toBe("skipped");
    expect(await balanceOf(u.id)).toBe(10_000n);
  });

  it("marks uncertain submissions UNKNOWN without refunding", async () => {
    behaviour.place = "timeout";
    const u = await customer(10_000n);
    const r = await place(u.id);
    if (!r.ok) throw new Error("place failed");
    expect(await fulfillment.processNewOrder(r.supplierOrderId!)).toBe("unknown");
    const o = await order(r.orderNumber);
    expect(o.status).toBe("UNKNOWN");
    expect(o.items[0]!.refunds).toHaveLength(0);
    expect(await balanceOf(u.id)).toBe(0n);
  });

  it("refunds the undelivered units of a partial order exactly once", async () => {
    behaviour.place = "ok";
    behaviour.status = (qty) => ({
      state: "partial",
      rawStatus: "Partial",
      remains: qty - 1,
      accounts: ["only@mail.test:x"],
      files: [],
    });
    const u = await customer(30_000n);
    const r = await place(u.id, 3);
    if (!r.ok) throw new Error("place failed");
    await fulfillment.processNewOrder(r.supplierOrderId!, { waitMs: 1 });
    const item = (await order(r.orderNumber)).items[0]!;
    await fulfillment.syncOrderItem(item.id, { force: true });
    const o = await order(r.orderNumber);
    expect(o.status).toBe("PARTIAL");
    expect(o.items[0]!.remains).toBe(2);
    expect(o.items[0]!.refunds.map((x) => x.amount)).toEqual([20_000n]);
    expect(await balanceOf(u.id)).toBe(20_000n);
  });

  it("blocks checkout when the stock is gone or the price changed", async () => {
    behaviour.stock = 0;
    const u = await customer(10_000n);
    expect(await place(u.id)).toMatchObject({ ok: false, code: "out_of_stock" });
    behaviour.stock = 100;
    expect(
      await checkout.placeWalletOrder({
        userId: u.id,
        slug,
        quantity: 1,
        expectedUnitPrice: 9_000n,
        idempotencyKey: randomUUID(),
      }),
    ).toMatchObject({ ok: false, code: "price_changed" });
    expect(await place(u.id, 11)).toMatchObject({ ok: false, code: "invalid_quantity" });
    expect(await balanceOf(u.id)).toBe(10_000n);
  });
});

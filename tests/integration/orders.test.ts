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
  /** Riwayat belanja selesai senilai `amount` (satu item) untuk menaikkan level. */
  const history = async (userId: string, amount: bigint, status: "COMPLETED" | "FAILED" = "COMPLETED") => {
    const product = await db.product.findUniqueOrThrow({ where: { slug } });
    return db.order.create({
      data: {
        orderNumber: `KD-H${randomUUID().slice(0, 8)}`,
        userId,
        status,
        paymentMethod: "WALLET",
        totalAmount: amount,
        idempotencyKey: randomUUID(),
        items: {
          create: {
            productId: product.id,
            productName: "Riwayat",
            quantity: 1,
            unitPrice: amount,
            supplierCost: 0n,
            status,
          },
        },
      },
      include: { items: true },
    });
  };

  it("applies the buyer level discount server-side and records it on the order & invoice", async () => {
    behaviour.place = "ok";
    const loyalty = await import("@/server/account/loyalty");
    const u = await customer(50_000n);
    await history(u.id, 600_000n); // Level 2 → 2%
    await history(u.id, 5_000_000n, "FAILED"); // gagal: tidak dihitung
    expect(await loyalty.getNetSpent(u.id)).toBe(600_000n);

    const quote = await checkout.getCheckoutQuote(slug);
    if (typeof quote === "string") throw new Error(quote);
    const price = await checkout.priceForUser(quote, u.id);
    expect(price).toMatchObject({ listUnitPrice: 10_000n, unitPrice: 9_800n, level: 2, discountBps: 200 });

    // Harga yang dilihat berbeda dengan perhitungan server → ditolak, saldo utuh.
    expect(
      await checkout.placeWalletOrder({
        userId: u.id,
        slug,
        quantity: 1,
        expectedUnitPrice: 10_000n,
        expectedPaidUnitPrice: 10_000n,
        idempotencyKey: randomUUID(),
      }),
    ).toMatchObject({ ok: false, code: "price_changed" });
    expect(await balanceOf(u.id)).toBe(50_000n);

    const r = await checkout.placeWalletOrder({
      userId: u.id,
      slug,
      quantity: 2,
      expectedUnitPrice: 10_000n,
      expectedPaidUnitPrice: 9_800n,
      idempotencyKey: randomUUID(),
    });
    if (!r.ok) throw new Error(r.code);
    const o = await order(r.orderNumber);
    expect(o).toMatchObject({ totalAmount: 19_600n, discountAmount: 400n, loyaltyLevel: 2 });
    expect(o.items[0]).toMatchObject({ unitPrice: 9_800n, listUnitPrice: 10_000n });
    expect(o.invoice).toMatchObject({ subtotal: 20_000n, discountAmount: 400n, total: 19_600n });
    expect(await balanceOf(u.id)).toBe(30_400n);
  });

  it("refunds reduce the net spend and the discount never goes below cost + minimum margin", async () => {
    const loyalty = await import("@/server/account/loyalty");
    const u = await customer(0n);
    const h = await history(u.id, 300_000n);
    await db.refund.create({
      data: {
        orderItemId: h.items[0]!.id,
        amount: 150_000n,
        reason: "uji",
        type: "MANUAL",
        status: "COMPLETED",
        referenceKey: `itest:${randomUUID()}`,
      },
    });
    expect(await loyalty.getNetSpent(u.id)).toBe(150_000n);
    expect((await loyalty.getUserLoyalty(u.id)).current.level).toBe(0);

    // Admin menaikkan diskon ke 20%: modal 7.500 + margin minimum 500 = batas 8.000.
    const admin = await db.user.create({ data: { email: `a-${randomUUID()}@test.local`, role: "SUPER_ADMIN" } });
    await loyalty.saveLoyaltyConfig(
      { enabled: true, levels: [{ level: 1, name: "Uji", minSpent: 1n, discountBps: 2_000 }] },
      admin.id,
    );
    try {
      const quote = await checkout.getCheckoutQuote(slug);
      if (typeof quote === "string") throw new Error(quote);
      expect((await checkout.priceForUser(quote, u.id)).unitPrice).toBe(8_000n);

      await loyalty.saveLoyaltyConfig(
        { enabled: false, levels: [{ level: 1, name: "Uji", minSpent: 1n, discountBps: 2_000 }] },
        admin.id,
      );
      expect((await checkout.priceForUser(quote, u.id)).unitPrice).toBe(10_000n);
    } finally {
      await db.siteSetting.delete({ where: { key: loyalty.LOYALTY_SETTING_KEY } });
    }
  });
  describe("QRIS langsung", () => {
    let direct: typeof import("@/server/orders/direct-qris");
    let deposits: typeof import("@/server/payment/deposits");
    let mock: typeof import("@/server/payment/mock");
    let webhook: typeof import("@/server/payment/webhook");

    beforeAll(async () => {
      direct = await import("@/server/orders/direct-qris");
      deposits = await import("@/server/payment/deposits");
      mock = await import("@/server/payment/mock");
      webhook = await import("@/server/payment/webhook");
      const value = {
        qrisEnabled: true,
        minDeposit: "10000",
        maxDeposit: "1000000",
        dailyMaxPerUser: "5000000",
        maxOpenPerUser: 5,
        feePerTransaction: "0",
        expirationMinutes: 30,
      };
      await db.siteSetting.upsert({ where: { key: "payment" }, create: { key: "payment", value }, update: { value } });
    });

    const start = (userId: string, quantity = 2, key = randomUUID()) =>
      direct.createDirectQrisOrder({
        userId,
        customerName: "Uji",
        slug,
        quantity,
        expectedUnitPrice: 10_000n,
        idempotencyKey: key,
      });
    const pay = (p: { providerReference: string | null; reference: string; amount: bigint }, deliveryId: string) => {
      const { rawBody, headers } = mock.buildSignedWebhook(
        {
          event: "payment.paid",
          transaction_id: p.providerReference!,
          external_order_id: p.reference,
          total_amount: Number(p.amount),
          paid_at: new Date().toISOString(),
        },
        { deliveryId },
      );
      return webhook.handlePaymentWebhook("mock", rawBody, headers);
    };
    const withPayment = (orderNumber: string) =>
      db.order.findUniqueOrThrow({
        where: { orderNumber },
        include: { items: true, invoice: true, payment: { include: { deposit: true } } },
      });

    it("creates an unpaid order with a QRIS bill, then pays it once via the webhook", async () => {
      behaviour.place = "ok";
      behaviour.stock = 100;
      behaviour.status = (qty) => ({
        state: "completed",
        rawStatus: "Completed",
        remains: 0,
        accounts: Array.from({ length: qty }, (_, i) => `qris${i}@mail.test:Rahasia-${i}`),
        files: [],
      });
      const u = await customer(0n);
      const key = randomUUID();
      const r = await start(u.id, 2, key);
      if (!r.ok) throw new Error(r.code);
      expect(await start(u.id, 2, key)).toEqual({ ok: true, orderNumber: r.orderNumber, reused: true });

      let o = await withPayment(r.orderNumber);
      expect(o).toMatchObject({ status: "PENDING_PAYMENT", paymentMethod: "DIRECT_QRIS", totalAmount: 20_000n, invoice: null });
      expect(o.items[0]!.status).toBe("PENDING_PAYMENT");
      const p = o.payment!;
      expect(p.status).toBe("WAITING_PAYMENT");
      expect(p.amount).toBe(20_000n + p.uniqueCode);

      expect((await pay(p, "q-1")).body.result).toBe("credited");
      expect((await pay(p, "q-2")).body.result).toBe("already_credited");

      o = await withPayment(r.orderNumber);
      expect(o.status === "PROCESSING" || o.status === "COMPLETED").toBe(true);
      expect(o.invoice).toMatchObject({ subtotal: 20_000n, total: 20_000n });
      // Kode unik tinggal sebagai saldo; pembelian dipotong tepat sekali.
      expect(await balanceOf(u.id)).toBe(p.uniqueCode);
      const purchases = await db.walletTransaction.count({
        where: { type: "PURCHASE", referenceType: "Order", referenceId: o.id },
      });
      expect(purchases).toBe(1);

      await fulfillment.syncOrderItem(o.items[0]!.id, { force: true });
      expect((await order(r.orderNumber)).status).toBe("COMPLETED");
    });

    it("cancels the order when the bill expires or the buyer cancels", async () => {
      const u = await customer(0n);
      const a = await start(u.id);
      const b = await start(u.id);
      if (!a.ok || !b.ok) throw new Error("start failed");

      expect(await direct.cancelDirectOrder(b.orderNumber, u.id)).toBe(true);
      const cancelled = await withPayment(b.orderNumber);
      expect(cancelled.status).toBe("CANCELLED");
      expect(cancelled.payment!.deposit!.status).toBe("CANCELLED");

      const pa = (await withPayment(a.orderNumber)).payment!;
      await deposits.expireStaleDeposits({ userId: u.id, now: new Date(pa.expiresAt!.getTime() + 11 * 60_000) });
      const expired = await withPayment(a.orderNumber);
      expect(expired.status).toBe("CANCELLED");
      expect(expired.items[0]!.status).toBe("CANCELLED");

      // Dibayar setelah dibatalkan → tidak memotong untuk pesanan; masuk antrean review.
      expect((await pay(expired.payment!, "late-1")).body.result).toBe("needs_review");
      expect((await withPayment(a.orderNumber)).status).toBe("CANCELLED");
      expect(await balanceOf(u.id)).toBe(0n);
    });

    it("only allows QRIS within the deposit limits", () => {
      const c = { qrisEnabled: true, minDeposit: 10_000n, maxDeposit: 1_000_000n };
      expect(direct.qrisAllowedFor(9_999n, c)).toBe(false);
      expect(direct.qrisAllowedFor(10_000n, c)).toBe(true);
      expect(direct.qrisAllowedFor(1_000_001n, c)).toBe(false);
      expect(direct.qrisAllowedFor(50_000n, { ...c, qrisEnabled: false })).toBe(false);
    });
  });
});

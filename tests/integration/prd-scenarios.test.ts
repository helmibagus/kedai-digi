/**
 * Skenario wajib PRD §27, satu test per nomor, agar mudah dicocokkan saat UAT.
 * Beberapa skenario juga tercakup di file lain; di sini dibuat eksplisit dan
 * dengan angka persis seperti di PRD.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { SupplierAdapter } from "@/server/supplier/types";

const url = process.env.TEST_DATABASE_URL;

const supplier = { mode: "ok" as "ok" | "timeout", placeCalls: 0 };
const SECRET = "Rahasia-Skenario-9";
let seq = 5000;

vi.mock("@/server/supplier/registry", async () => {
  const { SupplierError } = await import("@/server/supplier/types");
  const adapter: SupplierAdapter = {
    code: "prdtest",
    name: "PRD scenario supplier",
    baseUrl: "test://",
    currency: "IDR",
    listCatalog: async () => ({ items: [], nextCursor: null }),
    getBalance: async () => ({ amount: "0", currency: "IDR" }),
    getStock: async () => ({ stock: 100, available: true }),
    placeOrder: async () => {
      supplier.placeCalls++;
      if (supplier.mode === "timeout")
        throw new SupplierError("timeout", { retryable: false, code: "UNKNOWN_OUTCOME" });
      return { externalOrderId: String(++seq), charge: "1.0" };
    },
    getOrderStatus: async () => ({
      state: "completed",
      rawStatus: "Completed",
      remains: 0,
      accounts: [`akun@mail.test:${SECRET}`],
      files: [],
    }),
  };
  return {
    getSupplierAdapter: () => adapter,
    getSupplierAdapterByCode: (code: string) => (code === "prdtest" ? adapter : null),
  };
});

describe.skipIf(!url)("PRD §27 skenario wajib (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let deposits: typeof import("@/server/payment/deposits");
  let webhook: typeof import("@/server/payment/webhook");
  let mock: typeof import("@/server/payment/mock");
  let checkout: typeof import("@/server/orders/checkout");
  let fulfillment: typeof import("@/server/orders/fulfillment");
  let delivery: typeof import("@/server/orders/delivery");
  let queries: typeof import("@/server/orders/queries");
  let tickets: typeof import("@/server/support/tickets");
  let ledger: typeof import("@/server/wallet/ledger");
  let ops: typeof import("@/server/wallet/operations");
  let reconcile: typeof import("@/server/wallet/reconcile");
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
    deposits = await import("@/server/payment/deposits");
    webhook = await import("@/server/payment/webhook");
    mock = await import("@/server/payment/mock");
    checkout = await import("@/server/orders/checkout");
    fulfillment = await import("@/server/orders/fulfillment");
    delivery = await import("@/server/orders/delivery");
    queries = await import("@/server/orders/queries");
    tickets = await import("@/server/support/tickets");
    ledger = await import("@/server/wallet/ledger");
    ops = await import("@/server/wallet/operations");
    reconcile = await import("@/server/wallet/reconcile");

    const value = {
      qrisEnabled: true,
      minDeposit: "10000",
      maxDeposit: "1000000",
      dailyMaxPerUser: "3000000",
      maxOpenPerUser: 3,
      feePerTransaction: "100",
      expirationMinutes: 30,
    };
    await db.siteSetting.upsert({
      where: { key: "payment" },
      create: { key: "payment", value },
      update: { value },
    });
    await db.siteSetting.deleteMany({ where: { key: "maintenance" } });

    const sup = await db.supplier.upsert({
      where: { code: "prdtest" },
      create: { code: "prdtest", name: "PRD test", baseUrl: "test://" },
      update: {},
    });
    slug = `prd-${randomUUID().slice(0, 8)}`;
    const product = await db.product.create({
      data: {
        slug,
        name: "Produk skenario",
        sellingPrice: 10_000n,
        status: "APPROVED",
        deliveryType: "CREDENTIAL",
        minQty: 1,
        maxQty: 10,
      },
    });
    await db.supplierProduct.create({
      data: {
        supplierId: sup.id,
        externalId: `ext-${randomUUID().slice(0, 8)}`,
        productId: product.id,
        rawName: "Produk",
        supplierPrice: "0.4",
        supplierCurrency: "USD",
        costIdr: 7_000n,
        isAvailable: true,
        maxQty: 10,
      },
    });
  });

  type Role = "CUSTOMER" | "SUPPORT" | "FINANCE" | "ADMIN" | "SUPER_ADMIN";
  const user = (role: Role = "CUSTOMER") =>
    db.user.create({ data: { email: `s-${randomUUID()}@test.local`, role } });
  const fund = (userId: string, amount: bigint) =>
    db.$transaction((tx) =>
      ledger.postToWallet(tx, {
        userId,
        type: "ADJUSTMENT",
        direction: "CREDIT",
        amount,
        referenceType: "Test",
        referenceId: randomUUID(),
      }),
    );
  const balanceOf = async (userId: string) =>
    (await db.wallet.findUnique({ where: { userId } }))?.balance ?? 0n;
  const place = (userId: string) =>
    checkout.placeWalletOrder({
      userId,
      slug,
      quantity: 1,
      expectedUnitPrice: 10_000n,
      idempotencyKey: randomUUID(),
    });
  const paidWebhook = (p: { providerReference: string | null; reference: string; amount: bigint }) => {
    const { rawBody, headers } = mock.buildSignedWebhook({
      event: "payment.paid",
      transaction_id: p.providerReference!,
      external_order_id: p.reference,
      total_amount: Number(p.amount),
      paid_at: new Date().toISOString(),
    });
    return webhook.handlePaymentWebhook("mock", rawBody, headers);
  };
  async function deliveredItem(ownerId: string) {
    supplier.mode = "ok";
    await fund(ownerId, 10_000n);
    const r = await place(ownerId);
    if (!r.ok) throw new Error(`checkout gagal: ${r.code}`);
    await fulfillment.processNewOrder(r.supplierOrderId!, { waitMs: 1 });
    const o = await db.order.findUniqueOrThrow({
      where: { orderNumber: r.orderNumber },
      include: { items: true },
    });
    return { orderNumber: r.orderNumber, itemId: o.items[0]!.id };
  }

  it("1. webhook PAID yang sama 10× paralel → tepat satu kredit", async () => {
    const u = await user();
    const r = await deposits.createDeposit({ userId: u.id, amount: 25_000n, customerName: "Uji" });
    if (!r.ok) throw new Error(r.message);
    const d = await db.deposit.findUniqueOrThrow({ where: { id: r.depositId }, include: { payment: true } });
    await Promise.allSettled(Array.from({ length: 10 }, () => paidWebhook(d.payment!)));
    expect(await balanceOf(u.id)).toBe(d.amount);
    expect(await db.walletTransaction.count({ where: { referenceId: r.depositId, type: "DEPOSIT" } })).toBe(
      1,
    );
  });

  it("2. dua checkout paralel, saldo cukup untuk satu → satu sukses, satu insufficient_balance", async () => {
    supplier.mode = "ok";
    const u = await user();
    await fund(u.id, 10_000n);
    const results = await Promise.all([place(u.id), place(u.id)]);
    expect(results.filter((x) => x.ok)).toHaveLength(1);
    expect(results.filter((x) => !x.ok && x.code === "insufficient_balance")).toHaveLength(1);
    expect(await balanceOf(u.id)).toBe(0n);
  });

  it("3. supplier timeout → UNKNOWN tanpa retry otomatis", async () => {
    supplier.mode = "timeout";
    const u = await user();
    await fund(u.id, 10_000n);
    const r = await place(u.id);
    if (!r.ok) throw new Error("checkout gagal");
    const before = supplier.placeCalls;
    expect(await fulfillment.processNewOrder(r.supplierOrderId!)).toBe("unknown");
    expect(supplier.placeCalls).toBe(before + 1);
    // Job sinkronisasi berikutnya tidak boleh mengirim ulang pesanan.
    await fulfillment.syncOpenOrders({ timeBudgetMs: 2_000 });
    await fulfillment.processNewOrder(r.supplierOrderId!).catch(() => null);
    expect(supplier.placeCalls).toBe(before + 1);
    const o = await db.order.findUniqueOrThrow({ where: { orderNumber: r.orderNumber } });
    expect(o.status).toBe("UNKNOWN");
    expect(await balanceOf(u.id)).toBe(0n);
    supplier.mode = "ok";
  });

  it("4. dua refund paralel untuk item yang sama → satu refund", async () => {
    const u = await user();
    const { itemId } = await deliveredItem(u.id);
    const refund = () =>
      ops.refundOrderItemToWallet({
        orderItemId: itemId,
        amount: 10_000n,
        reason: "Akun tidak bisa login",
        type: "MANUAL",
        referenceKey: `ticket-refund:${itemId}`,
      });
    const settled = await Promise.allSettled([refund(), refund()]);
    expect(settled.filter((s) => s.status === "fulfilled" && s.value.applied)).toHaveLength(1);
    expect(await balanceOf(u.id)).toBe(10_000n);
    expect(await db.refund.count({ where: { orderItemId: itemId } })).toBe(1);
  });

  it("5. webhook PAID untuk payment EXPIRED → antrian review, saldo tidak bertambah", async () => {
    const u = await user();
    const r = await deposits.createDeposit({ userId: u.id, amount: 12_000n, customerName: "Uji" });
    if (!r.ok) throw new Error(r.message);
    const d = await db.deposit.findUniqueOrThrow({ where: { id: r.depositId }, include: { payment: true } });
    await db.payment.update({
      where: { id: d.paymentId! },
      data: { expiresAt: new Date(Date.now() - 60 * 60_000) },
    });
    await deposits.expireStaleDeposits({ userId: u.id });
    await paidWebhook(d.payment!);
    expect(await db.deposit.findUniqueOrThrow({ where: { id: r.depositId } })).toMatchObject({
      status: "EXPIRED",
      reviewFlag: true,
    });
    expect(await balanceOf(u.id)).toBe(0n);
  });

  // Direct pay (bayar QRIS langsung per pesanan) belum diaktifkan: semua checkout memakai saldo.
  // Saat direct pay dibangun, skenario ini wajib diisi sebelum fitur dinyalakan.
  it.todo("6. direct pay untuk produk yang habis setelah dibayar → refund ke wallet");

  it("7. user tidak bisa mengakses pesanan, tiket, atau data pengiriman milik user lain (IDOR)", async () => {
    const owner = await user();
    const attacker = await user();
    const { orderNumber, itemId } = await deliveredItem(owner.id);
    const ticket = await tickets.createTicket({
      userId: owner.id,
      category: "ORDER",
      subject: "Akun tidak bisa login",
      body: "Mohon dicek pesanan saya.",
      orderNumber,
    });

    expect(await queries.getUserOrder(attacker.id, orderNumber)).toBeNull();
    expect((await queries.listUserOrders(attacker.id, 1)).items).toHaveLength(0);
    expect(await tickets.getCustomerTicket(ticket.ticketNumber, attacker.id)).toBeNull();
    await expect(
      tickets.replyAsCustomer({ ticketNumber: ticket.ticketNumber, userId: attacker.id, body: "halo halo" }),
    ).rejects.toThrow();
    await expect(
      delivery.revealDelivery({ orderItemId: itemId, viewerId: attacker.id, mode: "owner" }),
    ).rejects.toThrow(/Tidak diizinkan/);
    // Staf non-SUPER_ADMIN tidak boleh membuka data lewat jalur "support".
    const support = await user("SUPPORT");
    await expect(
      delivery.revealDelivery({
        orderItemId: itemId,
        viewerId: support.id,
        mode: "support",
        reason: "Cek keluhan pelanggan via tiket",
      }),
    ).rejects.toThrow(/Tidak diizinkan/);
    // Pelanggan lain juga tidak bisa menautkan pesanan orang lain ke tiketnya.
    await expect(
      tickets.createTicket({
        userId: attacker.id,
        category: "ORDER",
        subject: "Pesanan saya",
        body: "Tolong cek pesanan ini.",
        orderNumber,
      }),
    ).rejects.toThrow();
  });

  it("8. SUPPORT tidak bisa melakukan adjustment saldo, juga di luar UI", async () => {
    const target = await user();
    const support = await user("SUPPORT");
    await expect(
      ops.requestAdjustment({
        userId: target.id,
        direction: "CREDIT",
        amount: 50_000n,
        reason: "Coba tambah saldo",
        requestedById: support.id,
      }),
    ).rejects.toThrow(/Tidak diizinkan/);

    const finance = await user("FINANCE");
    const req = await ops.requestAdjustment({
      userId: target.id,
      direction: "CREDIT",
      amount: 50_000n,
      reason: "Kompensasi gangguan",
      requestedById: finance.id,
    });
    await expect(ops.approveAdjustment(req.id, support.id)).rejects.toThrow(/Tidak diizinkan/);
    const admin = await user("ADMIN");
    await expect(ops.approveAdjustment(req.id, admin.id)).rejects.toThrow(/Tidak diizinkan/);
    expect(await balanceOf(target.id)).toBe(0n);
    expect((await db.walletAdjustment.findUniqueOrThrow({ where: { id: req.id } })).status).toBe("PENDING");
  });

  it("9. payload pengiriman tersimpan terenkripsi dan tidak muncul di log", async () => {
    const u = await user();
    const { itemId } = await deliveredItem(u.id);
    const payload = await db.deliveryPayload.findUniqueOrThrow({ where: { orderItemId: itemId } });
    expect(payload.ciphertext).toBeTruthy();
    expect(payload.ciphertext).not.toContain(SECRET);
    const data = await delivery.revealDelivery({ orderItemId: itemId, viewerId: u.id, mode: "owner" });
    expect(data.accounts[0]).toContain(SECRET);

    const like = `%${SECRET}%`;
    const leaks = await db.$queryRaw<Array<{ source: string; n: bigint }>>`
      SELECT 'ApiLog' AS source, count(*) AS n FROM "ApiLog" t WHERE t::text LIKE ${like}
      UNION ALL SELECT 'AuditLog', count(*) FROM "AuditLog" t WHERE t::text LIKE ${like}
      UNION ALL SELECT 'EmailLog', count(*) FROM "EmailLog" t WHERE t::text LIKE ${like}
      UNION ALL SELECT 'JobRun', count(*) FROM "JobRun" t WHERE t::text LIKE ${like}
      UNION ALL SELECT 'SupplierOrder', count(*) FROM "SupplierOrder" t WHERE t::text LIKE ${like}
      UNION ALL SELECT 'DeliveryAccessLog', count(*) FROM "DeliveryAccessLog" t WHERE t::text LIKE ${like}
      UNION ALL SELECT 'DeliveryPayload', count(*) FROM "DeliveryPayload" t WHERE t::text LIKE ${like}`;
    expect(leaks.filter((l) => l.n > 0n)).toEqual([]);
  });

  it("10. (prasyarat restore) setiap saldo cocok dengan ledger", async () => {
    // Uji restore sungguhan dijalankan manual (docs/operasional/restore-drill.md) dengan
    // `pnpm ops:reconcile` terhadap database hasil restore; ini memastikan pemeriksanya benar.
    const r = await reconcile.reconcileWallets();
    expect(r.mismatches).toEqual([]);
  });
});

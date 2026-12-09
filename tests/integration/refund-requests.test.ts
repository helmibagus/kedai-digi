import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Pengajuan refund SUPPORT → FINANCE (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let requests: typeof import("@/server/orders/refund-requests");
  let ops: typeof import("@/server/wallet/operations");
  let productId: string;

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
    ({ db } = await import("@/server/db"));
    requests = await import("@/server/orders/refund-requests");
    ops = await import("@/server/wallet/operations");
    const p = await db.product.create({
      data: {
        slug: `refund-uji-${randomUUID().slice(0, 8)}`,
        name: "Produk refund uji",
        sellingPrice: 10_000n,
        status: "APPROVED",
        deliveryType: "CREDENTIAL",
      },
    });
    productId = p.id;
  });

  const user = (role: "CUSTOMER" | "SUPPORT" | "FINANCE" | "ADMIN") =>
    db.user.create({ data: { email: `r-${randomUUID()}@test.local`, role } });
  const balanceOf = async (userId: string) =>
    (await db.wallet.findUnique({ where: { userId } }))?.balance ?? 0n;

  /** Pesanan selesai 2 × Rp10.000 milik pelanggan baru. */
  const completedItem = async () => {
    const c = await user("CUSTOMER");
    await db.wallet.create({ data: { userId: c.id } });
    const order = await db.order.create({
      data: {
        orderNumber: `KD-T-${randomUUID().slice(0, 8)}`,
        userId: c.id,
        status: "COMPLETED",
        paymentMethod: "WALLET",
        totalAmount: 20_000n,
        idempotencyKey: randomUUID(),
        items: {
          create: {
            productId,
            productName: "Produk refund uji",
            quantity: 2,
            unitPrice: 10_000n,
            supplierCost: 15_000n,
            status: "COMPLETED",
          },
        },
      },
      include: { items: true },
    });
    return { customer: c, itemId: order.items[0].id };
  };

  it("pengajuan tidak mengubah saldo; persetujuan oleh orang lain mengkredit tepat sekali", async () => {
    const { customer, itemId } = await completedItem();
    const support = await user("SUPPORT");
    const finance = await user("FINANCE");
    const key = randomUUID();

    const r = await requests.requestRefund({
      orderItemId: itemId,
      amount: 8_000n,
      reason: "Tiket #12: akun tidak bisa login",
      actorId: support.id,
      requestKey: key,
    });
    expect(r.created).toBe(true);
    expect(r.refund.status).toBe("PENDING_APPROVAL");
    expect(await balanceOf(customer.id)).toBe(0n);

    // Kirim ganda dari form yang sama → tidak membuat pengajuan baru.
    const again = await requests.requestRefund({
      orderItemId: itemId,
      amount: 8_000n,
      reason: "Tiket #12: akun tidak bisa login",
      actorId: support.id,
      requestKey: key,
    });
    expect(again.created).toBe(false);

    // SUPPORT tidak boleh menyetujui.
    await expect(requests.approveRefundRequest(r.refund.id, support.id)).rejects.toThrow();

    const done = await requests.approveRefundRequest(r.refund.id, finance.id);
    expect(done.status).toBe("COMPLETED");
    expect(done.approvedById).toBe(finance.id);
    expect(await balanceOf(customer.id)).toBe(8_000n);

    await expect(requests.approveRefundRequest(r.refund.id, finance.id)).rejects.toThrow(/sudah diputuskan/);
    expect(await balanceOf(customer.id)).toBe(8_000n);
  });

  it("pengaju tidak bisa menyetujui pengajuannya sendiri", async () => {
    const { itemId } = await completedItem();
    const admin = await user("ADMIN");
    const r = await requests.requestRefund({
      orderItemId: itemId,
      amount: 5_000n,
      reason: "Produk bermasalah",
      actorId: admin.id,
      requestKey: randomUUID(),
    });
    await expect(requests.approveRefundRequest(r.refund.id, admin.id)).rejects.toThrow(/berbeda/);
  });

  it("total pengajuan terbuka + refund selesai tidak boleh melebihi nilai item", async () => {
    const { customer, itemId } = await completedItem();
    const support = await user("SUPPORT");
    const finance = await user("FINANCE");
    await requests.requestRefund({
      orderItemId: itemId,
      amount: 15_000n,
      reason: "Satu akun mati",
      actorId: support.id,
      requestKey: randomUUID(),
    });
    await expect(
      requests.requestRefund({
        orderItemId: itemId,
        amount: 6_000n,
        reason: "Akun kedua mati",
        actorId: support.id,
        requestKey: randomUUID(),
      }),
    ).rejects.toThrow(/melebihi/);

    // Refund langsung oleh FINANCE di antara keduanya tetap dihitung saat persetujuan.
    await ops.refundOrderItemToWallet({
      orderItemId: itemId,
      amount: 10_000n,
      reason: "Refund langsung",
      type: "MANUAL",
      referenceKey: `manual:${randomUUID()}`,
      approvedById: finance.id,
    });
    const pending = await db.refund.findFirstOrThrow({
      where: { orderItemId: itemId, status: "PENDING_APPROVAL" },
    });
    await expect(requests.approveRefundRequest(pending.id, finance.id)).rejects.toThrow(/melebihi/);
    expect(await balanceOf(customer.id)).toBe(10_000n);

    const rejected = await requests.rejectRefundRequest(pending.id, finance.id, "Sudah direfund langsung");
    expect(rejected.status).toBe("REJECTED");
    expect(await requests.countPendingRefunds()).toBeGreaterThanOrEqual(0);
  });
});

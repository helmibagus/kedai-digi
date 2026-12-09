import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("wallet ledger (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let ops: typeof import("@/server/wallet/operations");
  let ledger: typeof import("@/server/wallet/ledger");
  let reconcile: typeof import("@/server/wallet/reconcile");

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
    ({ db } = await import("@/server/db"));
    ops = await import("@/server/wallet/operations");
    ledger = await import("@/server/wallet/ledger");
    reconcile = await import("@/server/wallet/reconcile");
  });

  const user = (role: "CUSTOMER" | "FINANCE" | "ADMIN" | "SUPER_ADMIN" = "CUSTOMER") =>
    db.user.create({ data: { email: `${role.toLowerCase()}-${randomUUID()}@test.local`, role } });

  const credit = (userId: string, amount: bigint, ref = randomUUID()) =>
    db.$transaction((tx) =>
      ledger.postToWallet(tx, {
        userId,
        type: "DEPOSIT",
        direction: "CREDIT",
        amount,
        referenceType: "Test",
        referenceId: ref,
      }),
    );
  const debit = (userId: string, amount: bigint, ref = randomUUID()) =>
    db.$transaction((tx) =>
      ledger.postToWallet(tx, {
        userId,
        type: "PURCHASE",
        direction: "DEBIT",
        amount,
        referenceType: "Test",
        referenceId: ref,
      }),
    );
  const balanceOf = async (userId: string) =>
    (await db.wallet.findUniqueOrThrow({ where: { userId } })).balance;

  it("is idempotent per reference and never goes negative under concurrency", async () => {
    const u = await user();
    const ref = randomUUID();
    const first = await credit(u.id, 100_000n, ref);
    const again = await credit(u.id, 100_000n, ref);
    expect(first.applied).toBe(true);
    expect(again.applied).toBe(false);
    expect(await balanceOf(u.id)).toBe(100_000n);

    // 10 debit Rp30.000 bersamaan dari saldo Rp100.000: tepat 3 berhasil.
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => debit(u.id, 30_000n)));
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const insufficient = results.filter(
      (r) => r.status === "rejected" && r.reason instanceof ledger.InsufficientBalanceError,
    ).length;
    expect(ok).toBe(3);
    expect(insufficient).toBe(7);
    expect(await balanceOf(u.id)).toBe(10_000n);

    // Rantai saldo konsisten.
    const txs = await db.walletTransaction.findMany({
      where: { wallet: { userId: u.id } },
      orderBy: { createdAt: "asc" },
    });
    expect(txs).toHaveLength(4);
    for (const t of txs) {
      expect(t.balanceAfter).toBe(
        t.direction === "CREDIT" ? t.balanceBefore + t.amount : t.balanceBefore - t.amount,
      );
    }
  });

  it("is enforced by the database too: no negative balance, append-only ledger", async () => {
    const u = await user();
    await credit(u.id, 5_000n);
    await expect(db.wallet.update({ where: { userId: u.id }, data: { balance: -1n } })).rejects.toThrow();
    const t = await db.walletTransaction.findFirstOrThrow({ where: { wallet: { userId: u.id } } });
    await expect(
      db.walletTransaction.update({ where: { id: t.id }, data: { note: "ubah" } }),
    ).rejects.toThrow();
    await expect(db.walletTransaction.delete({ where: { id: t.id } })).rejects.toThrow();
    expect(await db.walletTransaction.findUniqueOrThrow({ where: { id: t.id } })).toEqual(t);
  });

  it("credits a deposit exactly once and flags late or mismatched payments", async () => {
    const u = await user();
    const dep = await db.deposit.create({
      data: { userId: u.id, amount: 50_000n, provider: "test", status: "WAITING_PAYMENT" },
    });
    const [a, b] = await Promise.all([
      ops.creditDeposit(dep.id, { paidAmount: 50_000n }),
      ops.creditDeposit(dep.id, { paidAmount: 50_000n }),
    ]);
    expect([a.status, b.status].sort()).toEqual(["already_credited", "credited"]);
    expect(await balanceOf(u.id)).toBe(50_000n);
    expect((await db.deposit.findUniqueOrThrow({ where: { id: dep.id } })).status).toBe("PAID");

    const expired = await db.deposit.create({
      data: { userId: u.id, amount: 20_000n, provider: "test", status: "EXPIRED" },
    });
    expect((await ops.creditDeposit(expired.id, { paidAmount: 20_000n })).status).toBe("needs_review");
    expect((await db.deposit.findUniqueOrThrow({ where: { id: expired.id } })).reviewFlag).toBe(true);

    const wrong = await db.deposit.create({ data: { userId: u.id, amount: 30_000n, provider: "test" } });
    expect((await ops.creditDeposit(wrong.id, { paidAmount: 3_000n })).status).toBe("needs_review");
    expect((await db.deposit.findUniqueOrThrow({ where: { id: wrong.id } })).status).toBe("REJECTED");
    expect(await balanceOf(u.id)).toBe(50_000n);
  });

  it("reverses a deposit; a shortfall freezes the wallet instead of going negative", async () => {
    const u = await user();
    const dep = await db.deposit.create({ data: { userId: u.id, amount: 80_000n, provider: "test" } });
    await ops.creditDeposit(dep.id, { paidAmount: 80_000n });
    await debit(u.id, 60_000n); // sisa 20.000
    const r = await ops.reverseDeposit(dep.id, { reason: "chargeback gateway" });
    expect(r).toEqual({ status: "reversed", shortfall: 60_000n });
    expect(await balanceOf(u.id)).toBe(0n);
    const w = await db.wallet.findUniqueOrThrow({ where: { userId: u.id } });
    expect(w.status).toBe("FROZEN");
    expect(w.frozenReason).toMatch(/60000/);
    expect((await db.deposit.findUniqueOrThrow({ where: { id: dep.id } })).status).toBe("REVERSED");
    expect((await ops.reverseDeposit(dep.id, { reason: "ulang" })).status).toBe("already_reversed");

    // Wallet beku: kredit boleh, pembelian (debit) ditahan.
    await credit(u.id, 10_000n);
    await expect(debit(u.id, 1_000n)).rejects.toBeInstanceOf(ledger.WalletFrozenError);
  });

  it("requires a different person to approve adjustments", async () => {
    const customer = await user();
    const finance = await user("FINANCE");
    const sa = await user("SUPER_ADMIN");
    const req = await ops.requestAdjustment({
      userId: customer.id,
      direction: "CREDIT",
      amount: 25_000n,
      reason: "Kompensasi gangguan layanan",
      requestedById: finance.id,
    });
    await expect(ops.approveAdjustment(req.id, finance.id)).rejects.toMatchObject({ code: "SAME_PERSON" });
    // Database juga menolak penyetuju = pengaju.
    await expect(
      db.walletAdjustment.update({
        where: { id: req.id },
        data: { status: "REJECTED", decidedById: finance.id, decidedAt: new Date() },
      }),
    ).rejects.toThrow();
    await ops.approveAdjustment(req.id, sa.id, "ok");
    expect(await balanceOf(customer.id)).toBe(25_000n);
    await expect(ops.approveAdjustment(req.id, sa.id)).rejects.toMatchObject({ code: "NOT_PENDING" });

    const tooBig = await ops.requestAdjustment({
      userId: customer.id,
      direction: "DEBIT",
      amount: 99_000n,
      reason: "Koreksi kelebihan kredit",
      requestedById: finance.id,
    });
    await expect(ops.approveAdjustment(tooBig.id, sa.id)).rejects.toMatchObject({ code: "INSUFFICIENT" });
    expect((await db.walletAdjustment.findUniqueOrThrow({ where: { id: tooBig.id } })).status).toBe(
      "PENDING",
    );
    await ops.rejectAdjustment(tooBig.id, sa.id, "Nominal salah");
    await expect(ops.cancelAdjustment(tooBig.id, finance.id)).rejects.toMatchObject({ code: "NOT_PENDING" });

    const audits = await db.auditLog.count({
      where: {
        action: { in: ["wallet.adjust.request", "wallet.adjust.approve", "wallet.adjust.reject"] },
        entityId: { in: [req.id, tooBig.id] },
      },
    });
    expect(audits).toBe(4);
  });

  it("refunds an order item to the wallet once, never above the item value", async () => {
    const u = await user();
    const product = await db.product.create({
      data: { slug: `p-${randomUUID()}`, name: "Produk uji", sellingPrice: 15_000n },
    });
    const order = await db.order.create({
      data: {
        orderNumber: `KD-${randomUUID().slice(0, 8)}`,
        userId: u.id,
        paymentMethod: "WALLET",
        totalAmount: 30_000n,
        idempotencyKey: randomUUID(),
      },
    });
    const item = await db.orderItem.create({
      data: {
        orderId: order.id,
        productId: product.id,
        productName: "Produk uji",
        quantity: 2,
        unitPrice: 15_000n,
        supplierCost: 10_000n,
      },
    });
    const key = `auto:failed:${item.id}`;
    const [r1, r2] = await Promise.allSettled([
      ops.refundOrderItemToWallet({
        orderItemId: item.id,
        amount: 15_000n,
        reason: "Item gagal",
        type: "AUTO",
        referenceKey: key,
      }),
      ops.refundOrderItemToWallet({
        orderItemId: item.id,
        amount: 15_000n,
        reason: "Item gagal",
        type: "AUTO",
        referenceKey: key,
      }),
    ]);
    const applied = [r1, r2].filter((r) => r.status === "fulfilled" && r.value.applied).length;
    expect(applied).toBe(1);
    expect(await balanceOf(u.id)).toBe(15_000n);
    await expect(
      ops.refundOrderItemToWallet({
        orderItemId: item.id,
        amount: 20_000n,
        reason: "kelebihan",
        type: "MANUAL",
        referenceKey: `manual:${item.id}:1`,
      }),
    ).rejects.toBeInstanceOf(ops.RefundError);
    await ops.refundOrderItemToWallet({
      orderItemId: item.id,
      amount: 15_000n,
      reason: "sisa",
      type: "MANUAL",
      referenceKey: `manual:${item.id}:2`,
    });
    expect(await balanceOf(u.id)).toBe(30_000n);
  });

  it("reconciles every wallet balance against its ledger", async () => {
    const ok = await reconcile.reconcileWallets();
    expect(ok.mismatches).toEqual([]);
    expect(ok.wallets).toBeGreaterThan(0);

    // Simulasikan saldo yang diubah di luar ledger.
    const u = await user();
    await credit(u.id, 1_000n);
    await db.wallet.update({ where: { userId: u.id }, data: { balance: 9_999n } });
    const bad = await reconcile.reconcileWallets();
    expect(bad.mismatches.map((m) => m.userId)).toContain(u.id);
    expect((await reconcile.lastReconcile())?.status).toBe("FAILED");
    await db.wallet.update({ where: { userId: u.id }, data: { balance: 1_000n } });
  });
});

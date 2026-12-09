import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("deposit QRIS + webhook (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let deposits: typeof import("@/server/payment/deposits");
  let webhook: typeof import("@/server/payment/webhook");
  let mock: typeof import("@/server/payment/mock");
  let ops: typeof import("@/server/wallet/operations");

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
    ops = await import("@/server/wallet/operations");
    const value = {
      qrisEnabled: true,
      minDeposit: "10000",
      maxDeposit: "1000000",
      dailyMaxPerUser: "1500000",
      maxOpenPerUser: 2,
      feePerTransaction: "100",
      expirationMinutes: 30,
    };
    await db.siteSetting.upsert({
      where: { key: "payment" },
      create: { key: "payment", value },
      update: { value },
    });
  });

  const customer = () =>
    db.user.create({ data: { email: `c-${randomUUID()}@test.local`, role: "CUSTOMER" } });
  const balanceOf = async (userId: string) =>
    (await db.wallet.findUnique({ where: { userId } }))?.balance ?? 0n;
  const load = (id: string) => db.deposit.findUniqueOrThrow({ where: { id }, include: { payment: true } });

  async function send(
    event: string,
    p: { providerReference: string | null; reference: string; amount: bigint },
    opts: { amount?: bigint; deliveryId?: string } = {},
  ) {
    const { rawBody, headers } = mock.buildSignedWebhook(
      {
        event,
        transaction_id: p.providerReference!,
        external_order_id: p.reference,
        total_amount: Number(opts.amount ?? p.amount),
        paid_at: new Date().toISOString(),
      },
      { deliveryId: opts.deliveryId },
    );
    return webhook.handlePaymentWebhook("mock", rawBody, headers);
  }

  it("creates a QRIS deposit with a unique code and credits it exactly once", async () => {
    const u = await customer();
    const r = await deposits.createDeposit({ userId: u.id, amount: 50_000n, customerName: "Uji" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = await load(r.depositId);
    expect(d.status).toBe("WAITING_PAYMENT");
    expect(d.payment!.status).toBe("WAITING_PAYMENT");
    expect(d.payment!.uniqueCode).toBeGreaterThan(0n);
    expect(d.amount).toBe(50_000n + d.payment!.uniqueCode);
    expect(d.payment!.reference).toMatch(/^DEP-\d{6}-[A-Z2-9]{6}$/);

    // Klik ganda: nominal sama dipakai ulang, bukan tagihan baru.
    const again = await deposits.createDeposit({ userId: u.id, amount: 50_000n, customerName: "Uji" });
    expect(again).toEqual({ ok: true, depositId: r.depositId, reused: true });

    const first = await send("payment.paid", d.payment!, { deliveryId: "dlv-a" });
    expect(first).toMatchObject({ status: 200, body: { ok: true, result: "credited" } });
    // Webhook yang sama dikirim ulang + event berbeda untuk transaksi yang sama.
    expect((await send("payment.paid", d.payment!, { deliveryId: "dlv-a" })).body.result).toBe("duplicate");
    expect((await send("payment.paid", d.payment!, { deliveryId: "dlv-b" })).body.result).toBe(
      "already_credited",
    );

    expect(await balanceOf(u.id)).toBe(d.amount);
    const after = await load(r.depositId);
    expect(after.status).toBe("PAID");
    expect(after.payment).toMatchObject({ status: "PAID", fee: 100n, netAmount: d.amount - 100n });
  });

  it("rejects bad signatures without writing anything", async () => {
    const u = await customer();
    const r = await deposits.createDeposit({ userId: u.id, amount: 20_000n, customerName: "Uji" });
    if (!r.ok) throw new Error(r.message);
    const d = await load(r.depositId);
    const { rawBody, headers } = mock.buildSignedWebhook(
      {
        event: "payment.paid",
        transaction_id: d.payment!.providerReference!,
        external_order_id: d.payment!.reference,
        total_amount: Number(d.amount),
      },
      { secret: "attacker-secret-xxxxxxxx", deliveryId: `forged-${randomUUID()}` },
    );
    const out = await webhook.handlePaymentWebhook("mock", rawBody, headers);
    expect(out.status).toBe(401);
    expect(await balanceOf(u.id)).toBe(0n);
    expect(await db.paymentWebhookEvent.count({ where: { paymentReference: d.payment!.reference } })).toBe(0);
  });

  it("flags wrong amounts and late payments for review instead of crediting", async () => {
    const u = await customer();
    const a = await deposits.createDeposit({ userId: u.id, amount: 30_000n, customerName: "Uji" });
    const b = await deposits.createDeposit({ userId: u.id, amount: 40_000n, customerName: "Uji" });
    if (!a.ok || !b.ok) throw new Error("create failed");
    const da = await load(a.depositId);
    await send("payment.paid", da.payment!, { amount: da.amount - 1n });
    const ra = await load(a.depositId);
    expect(ra).toMatchObject({ status: "REJECTED", reviewFlag: true });
    expect(ra.payment).toMatchObject({ status: "PAID", reviewFlag: true });

    // B kedaluwarsa (lewat batas + jeda), lalu tetap dibayar.
    const db_ = await load(b.depositId);
    await db.payment.update({
      where: { id: db_.paymentId! },
      data: { expiresAt: new Date(Date.now() - 60 * 60_000) },
    });
    const exp = await deposits.expireStaleDeposits({ userId: u.id });
    expect(exp.expired).toBe(1);
    expect((await load(b.depositId)).status).toBe("EXPIRED");
    await send("payment.paid", db_.payment!);
    const rb = await load(b.depositId);
    expect(rb).toMatchObject({ status: "EXPIRED", reviewFlag: true });
    expect(await balanceOf(u.id)).toBe(0n);

    // Admin memverifikasi mutasi lalu mengkreditkan manual, sekali saja.
    const admin = await db.user.create({ data: { email: `f-${randomUUID()}@test.local`, role: "FINANCE" } });
    await ops.creditDepositManually(b.depositId, { actorId: admin.id, note: "Mutasi GoPay 12.05" });
    await expect(ops.creditDepositManually(b.depositId, { actorId: admin.id, note: "lagi" })).rejects.toThrow(
      /tidak bisa/,
    );
    expect(await balanceOf(u.id)).toBe(rb.amount);
    expect(await load(b.depositId)).toMatchObject({ status: "PAID", reviewFlag: false });
    expect(
      await db.auditLog.count({ where: { entityId: b.depositId, action: "deposit.credit_manual" } }),
    ).toBe(1);
  });

  it("enforces open-deposit and daily limits", async () => {
    const u = await customer();
    const one = await deposits.createDeposit({ userId: u.id, amount: 900_000n, customerName: "Uji" });
    const two = await deposits.createDeposit({ userId: u.id, amount: 500_000n, customerName: "Uji" });
    expect(one.ok && two.ok).toBe(true);
    const three = await deposits.createDeposit({ userId: u.id, amount: 10_000n, customerName: "Uji" });
    expect(three).toMatchObject({ ok: false, message: expect.stringMatching(/menunggu pembayaran/) });

    if (!two.ok) return;
    await deposits.cancelDeposit(two.depositId, u.id);
    expect((await load(two.depositId)).status).toBe("CANCELLED");
    // 900rb (menunggu) + 700rb > batas harian 1,5 jt.
    const four = await deposits.createDeposit({ userId: u.id, amount: 700_000n, customerName: "Uji" });
    expect(four).toMatchObject({ ok: false, message: expect.stringMatching(/Batas deposit harian/) });
  });

  it("is safe when the same paid webhook races itself", async () => {
    const u = await customer();
    const r = await deposits.createDeposit({ userId: u.id, amount: 15_000n, customerName: "Uji" });
    if (!r.ok) throw new Error(r.message);
    const d = await load(r.depositId);
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        send("payment.paid", d.payment!, { deliveryId: `race-${r.depositId}-${i % 2}` }),
      ),
    );
    expect(results.every((x) => x.status === 200 || x.status === 500)).toBe(true);
    expect(await balanceOf(u.id)).toBe(d.amount);
    expect(await db.walletTransaction.count({ where: { referenceId: r.depositId, type: "DEPOSIT" } })).toBe(
      1,
    );
  });
});

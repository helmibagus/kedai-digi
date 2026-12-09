import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Phase 6: tiket, pelanggan, laporan, maintenance (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let tickets: typeof import("@/server/support/tickets");
  let customers: typeof import("@/server/admin/customers");
  let metrics: typeof import("@/server/admin/metrics");
  let ledger: typeof import("@/server/wallet/ledger");
  let deposits: typeof import("@/server/payment/deposits");

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
    ({ db } = await import("@/server/db"));
    tickets = await import("@/server/support/tickets");
    customers = await import("@/server/admin/customers");
    metrics = await import("@/server/admin/metrics");
    ledger = await import("@/server/wallet/ledger");
    deposits = await import("@/server/payment/deposits");
  });

  const user = (role: "CUSTOMER" | "SUPPORT" | "SUPER_ADMIN" = "CUSTOMER") =>
    db.user.create({ data: { email: `a-${randomUUID()}@test.local`, role } });

  it("runs a ticket from creation to resolution without leaking internal notes", async () => {
    const c = await user();
    const staff = await user("SUPPORT");
    await expect(
      tickets.createTicket({
        userId: c.id,
        category: "ORDER",
        subject: "Akun tidak bisa login",
        body: "akunnya buyer@gmail.com:Rahasia123 tidak bisa dipakai",
      }),
    ).rejects.toThrow(/password/);

    const t = await tickets.createTicket({
      userId: c.id,
      category: "PAYMENT",
      subject: "Saldo belum masuk",
      body: "Saya sudah bayar deposit DEP-261208-ABCDEF tadi pagi tapi saldo belum bertambah.",
    });
    expect(t.ticketNumber).toMatch(tickets.TICKET_NUMBER_RE);
    expect(t.priority).toBe("HIGH");

    await tickets.replyAsStaff({
      ticketNumber: t.ticketNumber,
      staffId: staff.id,
      body: "Cek mutasi dulu",
      internal: true,
    });
    let s = await tickets.getStaffTicket(t.ticketNumber);
    expect(s).toMatchObject({ status: "OPEN", firstResponseAt: null });

    await tickets.replyAsStaff({
      ticketNumber: t.ticketNumber,
      staffId: staff.id,
      body: "Halo, sedang kami cek.",
      internal: false,
    });
    s = await tickets.getStaffTicket(t.ticketNumber);
    expect(s?.status).toBe("WAITING_CUSTOMER");
    expect(s?.firstResponseAt).not.toBeNull();
    expect(s?.assignedToId).toBe(staff.id);

    const mine = await tickets.getCustomerTicket(t.ticketNumber, c.id);
    expect(mine?.messages.map((m) => m.body)).toEqual([
      "Saya sudah bayar deposit DEP-261208-ABCDEF tadi pagi tapi saldo belum bertambah.",
      "Halo, sedang kami cek.",
    ]);
    const other = await user();
    expect(await tickets.getCustomerTicket(t.ticketNumber, other.id)).toBeNull();

    await tickets.replyAsCustomer({
      ticketNumber: t.ticketNumber,
      userId: c.id,
      body: "Baik, saya tunggu kabarnya ya.",
    });
    expect((await tickets.getStaffTicket(t.ticketNumber))?.status).toBe("OPEN");
    expect(await tickets.closeByCustomer(t.ticketNumber, c.id)).toBe(true);
    await expect(
      tickets.replyAsCustomer({
        ticketNumber: t.ticketNumber,
        userId: c.id,
        body: "Masih ada yang mau saya tanyakan.",
      }),
    ).rejects.toThrow(/ditutup/);
    expect(await db.emailLog.count({ where: { to: c.email } })).toBe(1);
  });

  it("only lets a customer link their own order to a ticket", async () => {
    const c = await user();
    const other = await user();
    const order = await db.order.create({
      data: {
        orderNumber: `KD-261208-${randomUUID()
          .slice(0, 6)
          .toUpperCase()
          .replace(/[^A-Z2-9]/g, "X")}`,
        userId: other.id,
        totalAmount: 1000n,
        paymentMethod: "WALLET",
        idempotencyKey: randomUUID(),
      },
    });
    await expect(
      tickets.createTicket({
        userId: c.id,
        category: "ORDER",
        subject: "Pesanan orang lain",
        body: "Mencoba menautkan pesanan milik orang lain.",
        orderNumber: order.orderNumber,
      }),
    ).rejects.toThrow(/tidak ditemukan/);
  });

  it("freezes wallets, suspends accounts and never touches staff", async () => {
    const c = await user();
    const admin = await user("SUPER_ADMIN");
    await db.$transaction((tx) =>
      ledger.postToWallet(tx, {
        userId: c.id,
        type: "ADJUSTMENT",
        direction: "CREDIT",
        amount: 10_000n,
        referenceType: "Test",
        referenceId: randomUUID(),
      }),
    );
    await customers.setWalletFrozen({
      userId: c.id,
      frozen: true,
      reason: "Dugaan fraud",
      actorId: admin.id,
    });
    await expect(
      db.$transaction((tx) =>
        ledger.postToWallet(tx, {
          userId: c.id,
          type: "PURCHASE",
          direction: "DEBIT",
          amount: 1_000n,
          referenceType: "Order",
          referenceId: randomUUID(),
        }),
      ),
    ).rejects.toBeInstanceOf(ledger.WalletFrozenError);
    await expect(
      customers.setWalletFrozen({ userId: c.id, frozen: true, reason: "lagi", actorId: admin.id }),
    ).rejects.toThrow(/sudah dibekukan/);
    await customers.setWalletFrozen({
      userId: c.id,
      frozen: false,
      reason: "Sudah diverifikasi",
      actorId: admin.id,
    });

    await db.session.create({
      data: { sessionToken: randomUUID(), userId: c.id, expires: new Date(Date.now() + 86400_000) },
    });
    await customers.setUserSuspended({
      userId: c.id,
      suspended: true,
      reason: "Penyalahgunaan",
      actorId: admin.id,
    });
    const u = await db.user.findUniqueOrThrow({ where: { id: c.id } });
    expect(u.status).toBe("SUSPENDED");
    expect(u.sessionVersion).toBe(1);
    expect(await db.session.count({ where: { userId: c.id } })).toBe(0);

    await expect(
      customers.setUserSuspended({ userId: admin.id, suspended: true, reason: "coba", actorId: admin.id }),
    ).rejects.toThrow(/tidak ditemukan/);
    expect(
      await db.auditLog.count({
        where: {
          entityId: { in: [c.id, (await db.wallet.findUniqueOrThrow({ where: { userId: c.id } })).id] },
        },
      }),
    ).toBe(3);
  });

  it("computes net sales, cost and profit per WIB day", async () => {
    const c = await user();
    // 23.30 WIB tanggal 1 Nov 2026 = 16.30 UTC → harus masuk tanggal 2026-11-01.
    const at = new Date("2026-11-01T16:30:00Z");
    const product = await db.product.create({
      data: {
        slug: `uji-laporan-${randomUUID().slice(0, 8)}`,
        name: "Uji",
        sellingPrice: 10_000n,
        status: "APPROVED",
      },
    });
    const mk = async (
      status: "COMPLETED" | "FAILED" | "PARTIAL",
      qty: number,
      price: bigint,
      cost: bigint,
      remains = 0,
    ) => {
      const o = await db.order.create({
        data: {
          orderNumber: `KD-261101-${randomBytes(3)
            .toString("hex")
            .toUpperCase()
            .replace(/[^A-Z2-9]/g, "Z")}`,
          userId: c.id,
          totalAmount: price * BigInt(qty),
          paymentMethod: "WALLET",
          idempotencyKey: randomUUID(),
          status,
          createdAt: at,
        },
      });
      return db.orderItem.create({
        data: {
          orderId: o.id,
          productId: product.id,
          productName: "Uji",
          quantity: qty,
          unitPrice: price,
          supplierCost: cost,
          status,
          remains,
        },
      });
    };
    await mk("COMPLETED", 2, 10_000n, 15_000n);
    const failed = await mk("FAILED", 1, 20_000n, 16_000n);
    await db.refund.create({
      data: {
        orderItemId: failed.id,
        amount: 20_000n,
        reason: "gagal",
        type: "AUTO",
        status: "COMPLETED",
        referenceKey: randomUUID(),
      },
    });
    const partial = await mk("PARTIAL", 4, 5_000n, 16_000n, 3);
    await db.refund.create({
      data: {
        orderItemId: partial.id,
        amount: 15_000n,
        reason: "sisa",
        type: "AUTO",
        status: "COMPLETED",
        referenceKey: randomUUID(),
      },
    });
    const { from, to } = metrics.wibRange("2026-11-01", "2026-11-01");
    const rows = await metrics.salesByDay(from, to);
    // Hanya data uji ini yang bertanggal 1 Nov di DB uji.
    expect(rows).toEqual([
      {
        day: "2026-11-01",
        orders: 3,
        gross: 60_000n,
        refunded: 35_000n,
        net: 25_000n,
        cost: 19_000n,
        profit: 6_000n,
      },
    ]);
  });

  it("blocks new deposits while maintenance mode is on", async () => {
    const c = await user();
    await db.siteSetting.upsert({
      where: { key: "payment" },
      create: {
        key: "payment",
        value: {
          qrisEnabled: true,
          minDeposit: "10000",
          maxDeposit: "1000000",
          dailyMaxPerUser: "3000000",
          maxOpenPerUser: 3,
          feePerTransaction: "100",
          expirationMinutes: 30,
        },
      },
      update: {},
    });
    await db.siteSetting.upsert({
      where: { key: "maintenance" },
      create: { key: "maintenance", value: { enabled: true, message: "Sedang pemeliharaan uji" } },
      update: { value: { enabled: true, message: "Sedang pemeliharaan uji" } },
    });
    expect(await deposits.createDeposit({ userId: c.id, amount: 20_000n, customerName: "Uji" })).toEqual({
      ok: false,
      message: "Sedang pemeliharaan uji",
    });
    await db.siteSetting.update({ where: { key: "maintenance" }, data: { value: { enabled: false } } });
    expect((await deposits.createDeposit({ userId: c.id, amount: 20_000n, customerName: "Uji" })).ok).toBe(
      true,
    );
  });

  it("menghitung metrik operasional PRD §24 tanpa galat pada periode kosong maupun berisi", async () => {
    const empty = await metrics.operationalMetrics(new Date("2000-01-01"), new Date("2000-01-02"));
    expect(empty.payments.successRate).toBeNull();
    expect(empty.supplier.failureRate).toBeNull();
    const c = await user();
    await db.order.create({
      data: {
        orderNumber: `KD-M-${randomUUID().slice(0, 8)}`,
        userId: c.id,
        status: "COMPLETED",
        paymentMethod: "WALLET",
        totalAmount: 1_000n,
        idempotencyKey: randomUUID(),
      },
    });
    const all = await metrics.operationalMetrics(
      new Date(Date.now() - 3_600_000),
      new Date(Date.now() + 60_000),
    );
    expect(all.conversion.newCustomers).toBeGreaterThanOrEqual(1);
    expect(all.conversion.converted).toBeGreaterThanOrEqual(1);
    expect(all.conversion.rate).not.toBeNull();
  });

  it("menandai akun lain yang memakai IP yang sama, tanpa menyertakan staf", async () => {
    const a = await user();
    const b = await user();
    const staff = await user("SUPPORT");
    const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    for (const u of [a, b, staff]) {
      await db.session.create({
        data: { sessionToken: randomUUID(), userId: u.id, ip, expires: new Date(Date.now() + 86_400_000) },
      });
    }
    const risk = await customers.getRiskSignals(a.id);
    expect(risk.sharedAccounts.map((x) => x.id)).toEqual([b.id]);
    expect(risk.flags[0]).toMatch(/IP yang sama/);
    const alone = await customers.getRiskSignals((await user()).id);
    expect(alone.flags).toEqual([]);
  });
});

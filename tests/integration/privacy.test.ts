import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Hak data pribadi: ekspor & hapus akun (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let privacy: typeof import("@/server/account/privacy");
  let ledger: typeof import("@/server/wallet/ledger");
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
    privacy = await import("@/server/account/privacy");
    ledger = await import("@/server/wallet/ledger");
    const p = await db.product.create({
      data: {
        slug: `privasi-${randomUUID().slice(0, 8)}`,
        name: "Produk privasi",
        sellingPrice: 5_000n,
        status: "APPROVED",
        deliveryType: "CREDENTIAL",
      },
    });
    productId = p.id;
  });

  const customer = async () => {
    const u = await db.user.create({
      data: { email: `p-${randomUUID()}@test.local`, name: "Budi Uji", passwordHash: "x", role: "CUSTOMER" },
    });
    await db.$transaction((tx) =>
      ledger.postToWallet(tx, {
        userId: u.id,
        type: "ADJUSTMENT",
        direction: "CREDIT",
        amount: 12_000n,
        referenceType: "Test",
        referenceId: randomUUID(),
      }),
    );
    return u;
  };
  const order = (userId: string, status: "COMPLETED" | "PROCESSING") =>
    db.order.create({
      data: {
        orderNumber: `KD-P-${randomUUID().slice(0, 8)}`,
        userId,
        status,
        paymentMethod: "WALLET",
        totalAmount: 5_000n,
        idempotencyKey: randomUUID(),
        items: {
          create: {
            productId,
            productName: "Produk privasi",
            quantity: 1,
            unitPrice: 5_000n,
            supplierCost: 3_000n,
            status,
            deliveryPayload: {
              create: {
                deliveryType: "CREDENTIAL",
                ciphertext: "v1.rahasia",
                keyVersion: 1,
                maskedHint: "a***",
              },
            },
          },
        },
      },
    });

  it("ekspor berisi profil, saldo, dan pesanan tanpa data akun rahasia", async () => {
    const u = await customer();
    await order(u.id, "COMPLETED");
    const data = await privacy.exportPersonalData(u.id);
    expect(data.profile.email).toBe(u.email);
    expect(data.wallet?.balance).toBe("12000");
    expect(data.orders).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain("v1.rahasia");
  });

  it("menolak hapus akun selama ada pesanan yang masih diproses", async () => {
    const u = await customer();
    await order(u.id, "PROCESSING");
    const check = await privacy.checkAccountDeletion(u.id);
    expect(check.ok).toBe(false);
    await expect(privacy.deleteOwnAccount(u.id)).rejects.toThrow(/diproses/);
  });

  it("menganonimkan akun, membekukan wallet, menghapus data pesanan, ledger tetap utuh", async () => {
    const u = await customer();
    const o = await order(u.id, "COMPLETED");
    await db.session.create({
      data: { sessionToken: randomUUID(), userId: u.id, expires: new Date(Date.now() + 86_400_000) },
    });
    const txBefore = await db.walletTransaction.count({ where: { wallet: { userId: u.id } } });

    await privacy.deleteOwnAccount(u.id);

    const after = await db.user.findUniqueOrThrow({ where: { id: u.id }, include: { wallet: true } });
    expect(after.status).toBe("DELETED");
    expect(after.email).toBe(`deleted+${u.id}@deleted.invalid`);
    expect(after.name).toBeNull();
    expect(after.passwordHash).toBeNull();
    expect(after.wallet?.status).toBe("FROZEN");
    expect(after.wallet?.balance).toBe(12_000n);
    expect(await db.session.count({ where: { userId: u.id } })).toBe(0);
    expect(await db.walletTransaction.count({ where: { wallet: { userId: u.id } } })).toBe(txBefore);
    const item = await db.orderItem.findFirstOrThrow({
      where: { orderId: o.id },
      include: { deliveryPayload: true },
    });
    expect(item.deliveryPayload?.ciphertext).toBeNull();
    expect(item.deliveryPayload?.purgedAt).not.toBeNull();

    // Email lama bisa dipakai mendaftar lagi.
    await expect(db.user.create({ data: { email: u.email } })).resolves.toBeTruthy();
  });
});

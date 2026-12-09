import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Masa simpan data pesanan (database)", () => {
  type Db = typeof import("@/server/db").db;
  let db: Db;
  let retention: typeof import("@/server/orders/retention");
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
    retention = await import("@/server/orders/retention");
    const p = await db.product.create({
      data: {
        slug: `retensi-${randomUUID().slice(0, 8)}`,
        name: "Produk retensi",
        sellingPrice: 1_000n,
        status: "APPROVED",
        deliveryType: "CREDENTIAL",
      },
    });
    productId = p.id;
  });

  const payloadAt = async (createdAt: Date) => {
    const u = await db.user.create({ data: { email: `t-${randomUUID()}@test.local` } });
    const order = await db.order.create({
      data: {
        orderNumber: `KD-R-${randomUUID().slice(0, 8)}`,
        userId: u.id,
        status: "COMPLETED",
        paymentMethod: "WALLET",
        totalAmount: 1_000n,
        idempotencyKey: randomUUID(),
        items: {
          create: {
            productId,
            productName: "Produk retensi",
            quantity: 1,
            unitPrice: 1_000n,
            supplierCost: 500n,
            status: "COMPLETED",
          },
        },
      },
      include: { items: true },
    });
    return db.deliveryPayload.create({
      data: {
        orderItemId: order.items[0].id,
        deliveryType: "CREDENTIAL",
        ciphertext: "v1.dummy",
        keyVersion: 1,
        maskedHint: "a***@contoh.test",
        createdAt,
      },
    });
  };

  it("tanpa masa simpan tidak ada yang dihapus", async () => {
    const old = await payloadAt(new Date(Date.now() - 400 * 86_400_000));
    const r = await retention.purgeExpiredDeliveries({ retentionDays: null });
    expect(r.skipped).toBe(true);
    expect((await db.deliveryPayload.findUniqueOrThrow({ where: { id: old.id } })).ciphertext).toBe(
      "v1.dummy",
    );
  });

  it("menghapus ciphertext yang lewat masa simpan dan menyisakan metadata", async () => {
    const now = new Date();
    const old = await payloadAt(new Date(now.getTime() - 31 * 86_400_000));
    const fresh = await payloadAt(new Date(now.getTime() - 29 * 86_400_000));
    const r = await retention.purgeExpiredDeliveries({ retentionDays: 30, now });
    expect(r.purged).toBeGreaterThanOrEqual(1);

    const o = await db.deliveryPayload.findUniqueOrThrow({ where: { id: old.id } });
    expect(o.ciphertext).toBeNull();
    expect(o.purgedAt).not.toBeNull();
    expect(o.maskedHint).toBe("a***@contoh.test");
    expect((await db.deliveryPayload.findUniqueOrThrow({ where: { id: fresh.id } })).ciphertext).toBe(
      "v1.dummy",
    );

    // Dijalankan lagi: tidak ada yang tersisa untuk dihapus dari data tadi.
    const again = await retention.purgeExpiredDeliveries({ retentionDays: 30, now });
    expect(again.purged).toBe(0);
  });
});

/**
 * Data awal E2E pada database KOSONG yang sudah dimigrasi. Dijalankan oleh
 * Playwright globalSetup lewat `tsx --conditions=react-server`.
 * Jangan pernah dijalankan terhadap database production (dicek di bawah).
 */
import { encryptSecret } from "@/server/crypto";
import { db } from "@/server/db";
import { hashPassword } from "@/server/auth/password";
import { E2E } from "./fixtures";

if (process.env.APP_ENV !== "development" || !/127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Seed E2E hanya untuk database lokal/CI dengan APP_ENV=development.");
}
if ((await db.user.count()) > 0) throw new Error("Database E2E harus kosong (jalankan ulang migrasi).");

const verified = { emailVerifiedAt: new Date(), termsAcceptedAt: new Date(), termsVersion: "e2e" };

async function person(
  key: keyof typeof E2E.users,
  role: "CUSTOMER" | "SUPPORT" | "SUPER_ADMIN",
  twoFactor = false,
) {
  const u = E2E.users[key];
  const user = await db.user.create({
    data: { email: u.email, name: u.name, role, passwordHash: await hashPassword(u.password), ...verified },
  });
  await db.wallet.create({ data: { userId: user.id } });
  if (twoFactor) {
    await db.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorEnabledAt: new Date(),
        twoFactorSecret: encryptSecret(E2E.totpSecret, `totp:${user.id}`).envelope,
      },
    });
  }
}

await person("admin", "SUPER_ADMIN", true);
await person("support", "SUPPORT");
await person("buyer", "CUSTOMER");
await person("other", "CUSTOMER");

await db.exchangeRate.create({
  data: {
    baseCurrency: "USD",
    quoteCurrency: "IDR",
    rate: "16500",
    source: "admin",
    effectiveAt: new Date(Date.now() - 86_400_000),
  },
});
await db.siteSetting.createMany({
  data: [
    { key: "fx:usd:auto", value: { enabled: false } },
    {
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
  ],
});

const supplier = await db.supplier.create({
  data: {
    code: "hstockplus",
    name: "HStockPlus",
    baseUrl: process.env.HSTOCKPLUS_BASE_URL ?? "http://127.0.0.1:4555/api/v2",
  },
});
const category = await db.category.create({ data: { slug: "email", name: "Email", isFeatured: true } });

for (const p of E2E.products) {
  const product = await db.product.create({
    data: {
      slug: p.slug,
      name: p.name,
      description: "Produk uji E2E.",
      categoryId: category.id,
      sellingPrice: p.price,
      status: "APPROVED",
      deliveryType: "CREDENTIAL",
      minQty: 1,
      maxQty: 10,
      reviewedAt: new Date(),
    },
  });
  await db.supplierProduct.create({
    data: {
      supplierId: supplier.id,
      externalId: p.externalId,
      productId: product.id,
      rawName: p.name,
      rawCategory: "Email-Gmail",
      supplierPrice: "0.85",
      supplierCurrency: "USD",
      costIdr: p.price - 4_000n,
      stock: 100,
      minQty: 1,
      maxQty: 10,
      isAvailable: true,
      lastSyncedAt: new Date(),
    },
  });
}

await db.$disconnect();
console.log("seed E2E selesai");

/**
 * Integration test sinkronisasi katalog terhadap PostgreSQL sungguhan.
 * Jalan hanya bila TEST_DATABASE_URL diset (database kosong yang sudah dimigrasi), mis. di CI.
 */
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("catalog sync (integration)", () => {
  let mod: {
    db: typeof import("@/lib/db").db;
    syncCatalog: typeof import("@/lib/catalog/sync").syncCatalog;
    MockSupplierAdapter: typeof import("@/lib/supplier/mock").MockSupplierAdapter;
    MOCK_CATALOG: typeof import("@/lib/supplier/mock").MOCK_CATALOG;
  };

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
    const [{ db }, { syncCatalog }, { MockSupplierAdapter, MOCK_CATALOG }] = await Promise.all([
      import("@/lib/db"),
      import("@/lib/catalog/sync"),
      import("@/lib/supplier/mock"),
    ]);
    mod = { db, syncCatalog, MockSupplierAdapter, MOCK_CATALOG };
    await db.exchangeRate.create({
      data: {
        baseCurrency: "USD",
        rate: "16250",
        source: "test",
        effectiveAt: new Date(Date.now() - 60_000),
      },
    });
  });

  afterAll(async () => {
    await mod?.db.$disconnect();
  });

  it("imports the whole catalog in batches as DRAFT, resuming from the cursor", async () => {
    const { db, syncCatalog, MockSupplierAdapter, MOCK_CATALOG } = mod;
    const adapter = new MockSupplierAdapter(MOCK_CATALOG, 3);

    // Budget 0 → tepat satu halaman per pemanggilan.
    const first = await syncCatalog(adapter, { timeBudgetMs: 0 });
    expect(first.processed).toBe(3);
    expect(first.done).toBe(false);

    let last = first;
    while (!last.done) last = await syncCatalog(adapter, { timeBudgetMs: 0 });

    const products = await db.product.findMany({ include: { supplierProducts: true, category: true } });
    expect(products).toHaveLength(MOCK_CATALOG.length);
    expect(products.every((p) => p.status === "DRAFT")).toBe(true);

    const chatgpt = products.find((p) => p.name.startsWith("ChatGPT"))!;
    // 2,80 USD × 16.250 × 1,02 = 46.410 → +15% = 53.371,5 → 53.400
    expect(chatgpt.supplierProducts[0]!.costIdr).toBe(46_410n);
    expect(chatgpt.sellingPrice).toBe(53_400n);
    expect(chatgpt.category?.name).toBe("Software & Produktivitas");

    const runs = await db.jobRun.findMany({ where: { job: "sync-products:mock" } });
    expect(runs.every((r) => r.status === "SUCCEEDED")).toBe(true);
  });

  it("is idempotent and applies curation rules on re-sync", async () => {
    const { db, syncCatalog, MockSupplierAdapter, MOCK_CATALOG } = mod;

    // Admin menyetujui semua produk & memblokir kategori Sosial Media.
    await db.product.updateMany({ data: { status: "APPROVED" } });
    await db.category.updateMany({ where: { slug: "sosial-media" }, data: { isBlocked: true } });

    const changed = MOCK_CATALOG.map((i) =>
      i.externalId === "m-101"
        ? { ...i, price: "42000" } // +10,5% → tahan harga, tunggu review
        : i.externalId === "m-102"
          ? { ...i, name: "Spotify Premium Individual 1 Bulan" } // konten berubah → review ulang
          : i,
    );
    const summary = await syncCatalog(new MockSupplierAdapter(changed, 100), { timeBudgetMs: 10_000 });
    expect(summary.created).toBe(0);
    expect(summary.processed).toBe(MOCK_CATALOG.length);

    const byExt = async (externalId: string) =>
      db.supplierProduct.findFirstOrThrow({ where: { externalId }, include: { product: true } });

    const netflix = await byExt("m-101");
    expect(netflix.product!.status).toBe("APPROVED");
    expect(netflix.product!.sellingPrice).toBe(43_700n); // harga lama tetap
    expect(netflix.product!.pendingSellingPrice).toBe(48_300n);

    const spotify = await byExt("m-102");
    expect(spotify.product!.status).toBe("DRAFT");

    const followers = await byExt("m-401");
    expect(followers.product!.status).toBe("REJECTED");

    const audit = await db.auditLog.count({ where: { action: "catalog.product.auto_status" } });
    expect(audit).toBe(2);

    // Sinkron ulang tanpa perubahan: tidak ada status berubah, tidak ada produk baru.
    const again = await syncCatalog(new MockSupplierAdapter(changed, 100), { timeBudgetMs: 10_000 });
    expect(again.created).toBe(0);
    expect(again.statusChanged).toBe(0);
    expect(await db.product.count()).toBe(MOCK_CATALOG.length);
  });
});

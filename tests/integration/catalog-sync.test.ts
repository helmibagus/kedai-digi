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
    db: typeof import("@/server/db").db;
    syncCatalog: typeof import("@/server/catalog/sync").syncCatalog;
    MockSupplierAdapter: typeof import("@/server/supplier/mock").MockSupplierAdapter;
    MOCK_CATALOG: typeof import("@/server/supplier/mock").MOCK_CATALOG;
    curation: typeof import("@/server/catalog/curation");
  };

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
    const [{ db }, { syncCatalog }, { MockSupplierAdapter, MOCK_CATALOG }, curation] = await Promise.all([
      import("@/server/db"),
      import("@/server/catalog/sync"),
      import("@/server/supplier/mock"),
      import("@/server/catalog/curation"),
    ]);
    mod = { db, syncCatalog, MockSupplierAdapter, MOCK_CATALOG, curation };
    // Angka contoh di tes ini memakai markup rata 15%.
    await db.siteSetting.upsert({
      where: { key: "pricing" },
      create: { key: "pricing", value: { tiers: [{ minCost: "0", bps: "1500" }] } },
      update: { value: { tiers: [{ minCost: "0", bps: "1500" }] } },
    });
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

    // Penahanan harga tetap berlaku di sinkron berikutnya sampai admin memutuskan.
    const held = await byExt("m-101");
    expect(held.product!.sellingPrice).toBe(43_700n);
    expect(held.product!.pendingSellingPrice).toBe(48_300n);
  });

  it("lets admins curate products, review prices, and block categories with an audit trail", async () => {
    const { db, curation } = mod;
    const admin = await db.user.create({
      data: { email: `admin-${randomBytes(4).toString("hex")}@test.local`, role: "ADMIN" },
    });
    const byExt = (externalId: string) =>
      db.supplierProduct.findFirstOrThrow({ where: { externalId }, include: { product: true } });

    // Spotify kembali ke DRAFT setelah ganti nama → disetujui lagi.
    const spotify = (await byExt("m-102")).product!;
    const approved = await curation.approveProducts([spotify.id, spotify.id], admin.id);
    expect(approved).toEqual({ changed: 1, skipped: [] });
    const again = await curation.approveProducts([spotify.id], admin.id);
    expect(again.skipped[0]?.reason).toBe("sudah aktif");

    // Harga jual di bawah harga minimum tidak bisa disetujui.
    const canva = (await byExt("m-201")).product!;
    await db.product.update({ where: { id: canva.id }, data: { status: "DRAFT", sellingPrice: 100n } });
    const low = await curation.approveProducts([canva.id], admin.id);
    expect(low.changed).toBe(0);
    expect(low.skipped[0]?.reason).toMatch(/harga minimum/);

    // Setujui harga baru Netflix.
    const netflix = (await byExt("m-101")).product!;
    expect(await curation.approvePendingPrice(netflix.id, admin.id)).toBe(true);
    const n2 = await db.product.findUniqueOrThrow({ where: { id: netflix.id } });
    expect(n2.sellingPrice).toBe(48_300n);
    expect(n2.pendingSellingPrice).toBeNull();
    expect(await curation.approvePendingPrice(netflix.id, admin.id)).toBe(false);
    expect(await db.priceHistory.count({ where: { productId: netflix.id, changedById: admin.id } })).toBe(1);

    // Tolak harga baru → harga lama dipertahankan, produk nonaktif.
    await db.product.update({ where: { id: netflix.id }, data: { pendingSellingPrice: 60_000n } });
    expect(await curation.rejectPendingPrice(netflix.id, admin.id, "lonjakan tidak wajar")).toBe(true);
    const n3 = await db.product.findUniqueOrThrow({ where: { id: netflix.id } });
    expect(n3).toMatchObject({ status: "INACTIVE", sellingPrice: 48_300n, pendingSellingPrice: null });

    // Blokir kategori Streaming → semua produknya ditolak.
    const streaming = await db.category.findUniqueOrThrow({ where: { slug: "streaming" } });
    expect(await curation.updateCategory(streaming.id, { isBlocked: true }, admin.id)).toBe(true);
    const inStreaming = await db.product.findMany({ where: { categoryId: streaming.id } });
    expect(inStreaming.length).toBeGreaterThan(0);
    expect(inStreaming.every((p) => p.status === "REJECTED")).toBe(true);

    // Aturan harga kategori tersimpan.
    await curation.updateCategory(streaming.id, { pricingMode: "PERCENT", pricingValue: 1000n }, admin.id);
    const s2 = await db.category.findUniqueOrThrow({ where: { id: streaming.id } });
    expect(s2).toMatchObject({ pricingMode: "PERCENT", pricingValue: 1000n, isBlocked: true });

    const actions = await db.auditLog.groupBy({
      by: ["action"],
      where: { actorId: admin.id },
      _count: { _all: true },
    });
    const count = (a: string) => actions.find((r) => r.action === a)?._count._all ?? 0;
    expect(count("catalog.product.approve")).toBe(1);
    expect(count("catalog.product.price_approve")).toBe(1);
    expect(count("catalog.product.price_reject")).toBe(1);
    expect(count("catalog.category.update")).toBe(2);
  });

  it("never runs two syncs for the same supplier at once, and releases the lock afterwards", async () => {
    const { syncCatalog, MockSupplierAdapter } = mod;
    const { SyncInProgressError } = await import("@/server/catalog/sync");
    // Adapter lambat agar dua sinkronisasi pasti tumpang tindih.
    class SlowAdapter extends MockSupplierAdapter {
      override async listCatalog(cursor: string | null) {
        await new Promise((r) => setTimeout(r, 300));
        return super.listCatalog(cursor);
      }
    }
    const results = await Promise.allSettled([
      syncCatalog(new SlowAdapter(), { timeBudgetMs: 2_000 }),
      syncCatalog(new SlowAdapter(), { timeBudgetMs: 2_000 }),
    ]);
    const rejected = results.filter((r) => r.status === "rejected");
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(SyncInProgressError);
    // Setelah selesai, kunci dilepas dan sinkronisasi berikutnya boleh jalan.
    await expect(syncCatalog(new MockSupplierAdapter(), { timeBudgetMs: 2_000 })).resolves.toBeTruthy();
  });
});

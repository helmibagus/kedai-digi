import { randomBytes } from "node:crypto";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

function model(calls: { n: number }, fail?: (n: number) => Error | null) {
  return new MockLanguageModelV4({
    doGenerate: async () => {
      calls.n++;
      const err = fail?.(calls.n);
      if (err) throw err;
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              title: `Produk Terjemahan ${calls.n}`,
              highlights: ["Pengiriman otomatis", "Siap pakai"],
              description: "Deskripsi dalam Bahasa Indonesia.\n\n- Poin satu",
            }),
          },
        ],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 800, noCache: 800, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 200, text: 200, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
}

describe.skipIf(!url)("AI localization (database)", () => {
  beforeAll(() => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
  });

  it("translates sellable products, protects AI/manual content from sync, and redoes AI on supplier changes", async () => {
    const { db } = await import("@/server/db");
    const { syncCatalog, resetSyncCursor } = await import("@/server/catalog/sync");
    const { MockSupplierAdapter, MOCK_CATALOG } = await import("@/server/supplier/mock");
    const { localizeBatch, countPendingLocalization, LocalizeBusyError } =
      await import("@/server/catalog/localize");

    // Katalog bersih + kurs agar item USD ikut masuk.
    await db.exchangeRate.create({
      data: {
        baseCurrency: "USD",
        quoteCurrency: "IDR",
        rate: "16250",
        source: "test",
        effectiveAt: new Date(Date.now() - 60_000),
      },
    });
    await resetSyncCursor("mock");
    let s;
    do s = await syncCatalog(new MockSupplierAdapter(), { timeBudgetMs: 10_000 });
    while (!s.done);

    const sellable = await db.product.count({
      where: { status: { in: ["DRAFT", "APPROVED"] }, supplierProducts: { some: { isAvailable: true } } },
    });
    expect(await countPendingLocalization()).toBe(sellable);

    const calls = { n: 0 };
    const r = await localizeBatch({ model: model(calls), concurrency: 3, timeBudgetMs: 30_000 });
    expect(r.done).toBe(sellable);
    expect(r.failed).toBe(0);
    expect(r.remaining).toBe(0);
    expect(r.inputTokens).toBe(800 * sellable);

    // Pilih dua produk yang baru diterjemahkan (DB berbagi dengan tes lain).
    const translated = await db.supplierProduct.findMany({
      where: { product: { contentSource: "AI" } },
      include: { product: true },
      orderBy: { externalId: "asc" },
      take: 2,
    });
    expect(translated).toHaveLength(2);
    const [netflixSp, spotifySp] = translated as [(typeof translated)[number], (typeof translated)[number]];
    const netflix = netflixSp.product!;
    expect(netflix.contentSource).toBe("AI");
    expect(netflix.name).toMatch(/^Produk Terjemahan/);
    expect(netflix.highlights).toEqual(["Pengiriman otomatis", "Siap pakai"]);
    expect(netflix.localizedFromHash).toBe(netflixSp.contentHash);
    // Produk tidak tersedia (m-501) tidak diterjemahkan.
    const unavailable = await db.supplierProduct.findFirstOrThrow({
      where: { externalId: "m-501" },
      include: { product: true },
    });
    expect(unavailable.product!.contentSource).toBe("SUPPLIER");

    // Suntingan manual pada satu produk.
    await db.product.update({
      where: { id: spotifySp.productId! },
      data: { contentSource: "MANUAL", name: "Spotify Premium (manual)" },
    });

    // Sinkron ulang tanpa perubahan supplier: konten AI & manual tetap.
    await resetSyncCursor("mock");
    do s = await syncCatalog(new MockSupplierAdapter(), { timeBudgetMs: 10_000 });
    while (!s.done);
    expect((await db.product.findUniqueOrThrow({ where: { id: netflix.id } })).name).toBe(netflix.name);
    expect((await db.product.findUniqueOrThrow({ where: { id: spotifySp.productId! } })).name).toBe(
      "Spotify Premium (manual)",
    );

    // Supplier mengubah teks Netflix & Spotify.
    const changed = MOCK_CATALOG.map((i) =>
      i.externalId === netflixSp.externalId || i.externalId === spotifySp.externalId
        ? { ...i, description: `${i.description ?? ""} (baru)` }
        : i,
    );
    await resetSyncCursor("mock");
    do s = await syncCatalog(new MockSupplierAdapter(changed), { timeBudgetMs: 10_000 });
    while (!s.done);
    const n2 = await db.product.findUniqueOrThrow({ where: { id: netflix.id } });
    expect(n2.contentSource).toBe("SUPPLIER"); // AI diulang
    expect(n2.highlights).toEqual([]);
    const sp2 = await db.product.findUniqueOrThrow({ where: { id: spotifySp.productId! } });
    expect(sp2.contentSource).toBe("MANUAL"); // manual tidak ditimpa
    expect(sp2.name).toBe("Spotify Premium (manual)");
    expect(sp2.reviewReason).toMatch(/Teks supplier berubah/);
    // Hanya produk AI yang berubah (dan masih bisa dijual) kembali menunggu terjemahan.
    const pendingAfter = await countPendingLocalization();
    expect(pendingAfter).toBe(n2.status === "DRAFT" || n2.status === "APPROVED" ? 1 : 0);

    // Kredensial AI bermasalah: batch berhenti lebih awal, produk tetap menunggu.
    const authErr = Object.assign(new Error("Invalid API key"), {
      name: "GatewayAuthenticationError",
      statusCode: 401,
    });
    const failing = await localizeBatch({ model: model({ n: 0 }, () => authErr), timeBudgetMs: 30_000 });
    expect(failing.done).toBe(0);
    if (pendingAfter > 0) expect(failing.stoppedReason).toMatch(/kredensial/);
    expect(failing.remaining).toBe(pendingAfter);

    // Dua batch bersamaan: yang kedua ditolak.
    const slow = new MockLanguageModelV4({
      doGenerate: async () => {
        await new Promise((r) => setTimeout(r, 500));
        throw new Error("lambat");
      },
    });
    const both = await Promise.allSettled([
      localizeBatch({ model: slow, timeBudgetMs: 20_000 }),
      localizeBatch({ model: slow, timeBudgetMs: 20_000 }),
    ]);
    expect(both.filter((b) => b.status === "rejected" && b.reason instanceof LocalizeBusyError)).toHaveLength(
      1,
    );

    expect(await db.auditLog.count({ where: { action: "catalog.localize.batch" } })).toBeGreaterThanOrEqual(
      2,
    );
  }, 60_000);
});

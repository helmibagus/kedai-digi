import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

const respond = (rate: number) =>
  (async () =>
    new Response(
      JSON.stringify({ date: new Date().toISOString().slice(0, 10), base: "USD", quote: "IDR", rate }),
    )) as unknown as typeof fetch;

describe.skipIf(!url)("USD rate auto-refresh (database)", () => {
  beforeAll(() => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      ENCRYPTION_KEYS: `1:${randomBytes(32).toString("base64")}`,
      HASH_PEPPER: randomBytes(32).toString("base64"),
      APP_ENV: "development",
    });
  });

  it("applies normal updates, holds large jumps, and respects manual mode", async () => {
    const { db } = await import("@/server/db");
    const fx = await import("@/server/catalog/fx");
    const { latestFxRate } = await import("@/server/catalog/settings");
    await db.exchangeRate.deleteMany({ where: { baseCurrency: "USD" } });
    await db.siteSetting.deleteMany({ where: { key: { in: [fx.FX_AUTO_KEY, fx.FX_STATUS_KEY] } } });

    // Belum ada kurs: diterapkan langsung.
    expect((await fx.refreshUsdRate({ fetchImpl: respond(16_500) })).message).toBe("kurs diperbarui");
    expect(Number(await latestFxRate("USD"))).toBe(16_500);

    // Perubahan kecil (0,6%): diterapkan.
    await fx.refreshUsdRate({ fetchImpl: respond(16_600) });
    expect(Number(await latestFxRate("USD"))).toBe(16_600);

    // Lonjakan > 5%: ditahan, kurs lama tetap.
    const held = await fx.refreshUsdRate({ fetchImpl: respond(18_500) });
    expect(held.ok).toBe(false);
    expect(held.message).toMatch(/tidak diterapkan otomatis/);
    expect(Number(await latestFxRate("USD"))).toBe(16_600);
    expect((await fx.getFxStatus())?.ok).toBe(false);

    // Admin menekan "Perbarui sekarang" (force): diterapkan.
    await fx.refreshUsdRate({ fetchImpl: respond(18_500), force: true });
    expect(Number(await latestFxRate("USD"))).toBe(18_500);

    // Mode manual: pembaruan otomatis tidak menyentuh kurs.
    await fx.setFxAuto(false, null);
    const manual = await fx.refreshUsdRate({ fetchImpl: respond(17_000) });
    expect(manual.message).toMatch(/mode manual/);
    expect(Number(await latestFxRate("USD"))).toBe(18_500);

    // Sumber gagal: status gagal, tidak melempar error.
    await fx.setFxAuto(true, null);
    const failing = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const failed = await fx.refreshUsdRate({ fetchImpl: failing });
    expect(failed).toMatchObject({ ok: false });
    expect(Number(await latestFxRate("USD"))).toBe(18_500);

    expect(await db.auditLog.count({ where: { action: "pricing.fx.auto_update" } })).toBe(3);
  });
});

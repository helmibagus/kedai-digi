import { describe, expect, it } from "vitest";
import { changeBps, fetchUsdIdr } from "./fx-core";

const NOW = new Date("2026-12-07T12:00:00Z");

function fakeFetch(responses: Record<string, { status?: number; body: unknown }>) {
  const urls: string[] = [];
  const impl = (async (url: string) => {
    urls.push(url);
    const key = url.includes("providers=BI") ? "bi" : "blend";
    const r = responses[key];
    if (!r) throw new TypeError("fetch failed");
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { impl, urls };
}

const ok = (rate: number, date = "2026-12-07") => ({ body: { date, base: "USD", quote: "IDR", rate } });

describe("fetchUsdIdr", () => {
  it("prefers Bank Indonesia data", async () => {
    const { impl, urls } = fakeFetch({ bi: ok(16_543.21) });
    await expect(fetchUsdIdr(impl, NOW)).resolves.toEqual({
      rate: "16543.21",
      date: "2026-12-07",
      source: "frankfurter:BI",
    });
    expect(urls).toHaveLength(1);
  });

  it("falls back to the blended rate when BI is unavailable", async () => {
    const { impl } = fakeFetch({ bi: { status: 404, body: { message: "No data" } }, blend: ok(16_600) });
    await expect(fetchUsdIdr(impl, NOW)).resolves.toMatchObject({ rate: "16600.00", source: "frankfurter" });
  });

  it("rejects implausible or stale rates", async () => {
    await expect(fetchUsdIdr(fakeFetch({ bi: ok(1.5), blend: ok(165_000) }).impl, NOW)).rejects.toThrow(
      /tidak wajar/,
    );
    await expect(
      fetchUsdIdr(fakeFetch({ bi: ok(16_500, "2026-11-01"), blend: ok(16_500, "2026-11-01") }).impl, NOW),
    ).rejects.toThrow(/kedaluwarsa/);
  });

  it("rejects malformed responses", async () => {
    const { impl } = fakeFetch({ bi: { body: { rate: "16500" } }, blend: { body: "<html>" } });
    await expect(fetchUsdIdr(impl, NOW)).rejects.toThrow();
  });
});

describe("changeBps", () => {
  it("computes relative change in basis points without floats", () => {
    expect(changeBps("18500", "16500.00")).toBe(1081n);
    expect(changeBps("16500.00", "16582.5")).toBe(50n);
    expect(changeBps("16500", "16500")).toBe(0n);
  });
});

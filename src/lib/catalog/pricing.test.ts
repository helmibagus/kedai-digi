import { describe, expect, it } from "vitest";
import {
  computeSellingPrice,
  DEFAULT_PRICING_CONFIG as cfg,
  gatewayFee,
  needsRepriceReview,
  priceFloor,
  resolveRule,
  roundUpTo,
  toIdr,
} from "./pricing";

describe("toIdr", () => {
  it("rounds IDR prices up to whole rupiah", () => {
    expect(toIdr("12500", "IDR", null, cfg.fxBufferBps)).toBe(12500n);
    expect(toIdr("12500.25", "IDR", null, cfg.fxBufferBps)).toBe(12501n);
  });

  it("applies exchange rate and FX buffer without float errors", () => {
    // 0.10 USD × 16.250 × 1.02 = 1.657,5 → 1.658
    expect(toIdr("0.10", "USD", "16250", 200n)).toBe(1658n);
    expect(toIdr("0.000300", "usd", "16250.5", 0n)).toBe(5n);
  });

  it("refuses non-IDR prices without a rate", () => {
    expect(() => toIdr("1", "USD", null, 0n)).toThrow("Kurs");
  });
});

describe("price floor", () => {
  it("covers cost + QRIS fee + minimum margin, rounded to Rp100", () => {
    const floor = priceFloor(10_000n, cfg);
    expect(floor % 100n).toBe(0n);
    expect(floor - gatewayFee(floor, cfg) - 10_000n).toBeGreaterThanOrEqual(cfg.minMargin);
    expect(floor).toBe(10_600n);
  });
});

describe("computeSellingPrice", () => {
  it("percentage markup, rounded up to Rp100", () => {
    const r = computeSellingPrice({ costIdr: 43_210n, rule: { mode: "PERCENT", value: 1500n }, config: cfg });
    // 43.210 + 15% = 49.691,5 → 49.692 → 49.700
    expect(r.sellingPrice).toBe(49_700n);
    expect(r.margin).toBe(6_490n);
    expect(r.belowFloor).toBe(false);
  });

  it("fixed markup", () => {
    expect(
      computeSellingPrice({ costIdr: 20_000n, rule: { mode: "FIXED", value: 2_550n }, config: cfg })
        .sellingPrice,
    ).toBe(22_600n);
  });

  it("raises a too-thin markup to the floor instead of selling at a loss", () => {
    const r = computeSellingPrice({ costIdr: 100_000n, rule: { mode: "PERCENT", value: 10n }, config: cfg });
    expect(r.sellingPrice).toBe(r.floor);
    expect(r.sellingPrice - gatewayFee(r.sellingPrice, cfg) - 100_000n).toBeGreaterThanOrEqual(cfg.minMargin);
  });

  it("custom price below the floor is flagged for deactivation", () => {
    const r = computeSellingPrice({
      costIdr: 10_000n,
      rule: { mode: "CUSTOM", value: 10_200n },
      config: cfg,
    });
    expect(r.sellingPrice).toBe(10_200n);
    expect(r.belowFloor).toBe(true);
  });

  it("custom price above the floor is kept exactly", () => {
    const r = computeSellingPrice({
      costIdr: 10_000n,
      rule: { mode: "CUSTOM", value: 14_999n },
      config: cfg,
    });
    expect(r.sellingPrice).toBe(14_999n);
    expect(r.belowFloor).toBe(false);
  });
});

describe("rules & repricing", () => {
  it("product rule beats category rule beats default", () => {
    const p = { mode: "CUSTOM" as const, value: 5n };
    const c = { mode: "FIXED" as const, value: 1n };
    expect(resolveRule(p, c, cfg)).toBe(p);
    expect(resolveRule(null, c, cfg)).toBe(c);
    expect(resolveRule(undefined, null, cfg)).toBe(cfg.defaultRule);
  });

  it("flags supplier price moves above 10% either way", () => {
    expect(needsRepriceReview(10_000n, 11_000n, cfg)).toBe(false);
    expect(needsRepriceReview(10_000n, 11_001n, cfg)).toBe(true);
    expect(needsRepriceReview(10_000n, 8_999n, cfg)).toBe(true);
    expect(needsRepriceReview(null, 8_999n, cfg)).toBe(false);
  });

  it("roundUpTo", () => {
    expect(roundUpTo(49_601n, 100n)).toBe(49_700n);
    expect(roundUpTo(49_600n, 100n)).toBe(49_600n);
    expect(roundUpTo(49_601n, 1n)).toBe(49_601n);
  });
});

import { describe, expect, it } from "vitest";
import {
  computeSellingPrice,
  DEFAULT_PRICING_CONFIG as cfg,
  gatewayFee,
  needsRepriceReview,
  priceFloor,
  resolveRule,
  validateTiers,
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
    expect(resolveRule(p, c, cfg, 10_000n)).toBe(p);
    expect(resolveRule(null, c, cfg, 10_000n)).toBe(c);
    expect(resolveRule(undefined, null, cfg, 10_000n)).toEqual({ mode: "PERCENT", value: 3000n });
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

describe("tiered global markup", () => {
  const price = (cost: bigint) =>
    computeSellingPrice({ costIdr: cost, rule: resolveRule(null, null, cfg, cost), config: cfg })
      .sellingPrice;

  it("uses 30% below Rp50.000, 25% up to Rp200.000, 20% above", () => {
    expect(price(10_000n)).toBe(13_000n);
    expect(price(100_000n)).toBe(125_000n);
    expect(price(200_000n)).toBe(250_000n);
    expect(price(500_000n)).toBe(600_000n);
  });

  it("never prices a dearer product below the top of the previous tier", () => {
    const topOfFirst = price(49_999n); // 30%
    expect(topOfFirst).toBe(65_000n);
    // Tanpa penyesuaian, modal Rp50.000 × 25% = Rp62.500 (lebih murah).
    expect(price(50_000n)).toBe(65_000n);
    expect(price(52_000n)).toBe(65_000n);
    expect(price(60_000n)).toBe(75_000n);
    expect(price(200_001n)).toBeGreaterThanOrEqual(price(200_000n));
    // Monoton di seluruh rentang.
    let last = 0n;
    for (let cost = 0n; cost <= 400_000n; cost += 997n) {
      const p = price(cost);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
  });

  it("keeps the minimum-margin floor for very cheap products", () => {
    // Modal Rp869: 30% = Rp1.130 → lantai (modal + QRIS + Rp500) = Rp1.400.
    expect(price(869n)).toBe(1_400n);
  });

  it("validates tier definitions", () => {
    expect(validateTiers(cfg.tiers)).toBeNull();
    expect(validateTiers([])).toMatch(/minimal/);
    expect(validateTiers([{ minCost: 1n, bps: 1000n }])).toMatch(/Rp0/);
    expect(
      validateTiers([
        { minCost: 0n, bps: 1000n },
        { minCost: 0n, bps: 500n },
      ]),
    ).toMatch(/naik/);
    expect(validateTiers([{ minCost: 0n, bps: 60_000n }])).toMatch(/500%/);
  });
});

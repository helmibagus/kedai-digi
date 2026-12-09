import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOYALTY_LEVELS as L,
  formatPercentBps,
  levelUnitPrice,
  loyaltyStatus,
  validateLevels,
} from "./loyalty";

describe("loyaltyStatus", () => {
  it("level 0 sebelum ambang pertama", () => {
    const s = loyaltyStatus(150_000n, L);
    expect(s.current.level).toBe(0);
    expect(s.next?.level).toBe(1);
    expect(s.toNext).toBe(50_000n);
    expect(s.progress).toBeCloseTo(0.75);
  });

  it("tepat di ambang naik level", () => {
    const s = loyaltyStatus(200_000n, L);
    expect(s.current.level).toBe(1);
    expect(s.current.discountBps).toBe(100);
    expect(s.toNext).toBe(300_000n);
    expect(s.progress).toBe(0);
  });

  it("level tertinggi tidak punya level berikutnya", () => {
    const s = loyaltyStatus(9_000_000n, L);
    expect(s.current.level).toBe(5);
    expect(s.next).toBeNull();
    expect(s.toNext).toBe(0n);
    expect(s.progress).toBe(1);
  });

  it("belanja negatif dianggap nol", () => {
    expect(loyaltyStatus(-5n, L).spent).toBe(0n);
  });
});

describe("levelUnitPrice", () => {
  it("memotong sesuai persen, dibulatkan ke bawah", () => {
    expect(levelUnitPrice(26_100n, 300, 0n)).toBe(25_317n); // 783 potongan
  });
  it("tidak turun di bawah modal + margin", () => {
    expect(levelUnitPrice(20_000n, 500, 19_500n)).toBe(19_500n);
  });
  it("tanpa diskon bila harga sudah di batas", () => {
    expect(levelUnitPrice(10_000n, 500, 10_000n)).toBe(10_000n);
    expect(levelUnitPrice(10_000n, 0, 0n)).toBe(10_000n);
  });
});

describe("validateLevels", () => {
  it("default valid", () => expect(validateLevels(L)).toBeNull());
  it("ambang harus naik", () => {
    const bad = L.map((l) => (l.level === 3 ? { ...l, minSpent: 400_000n } : l));
    expect(validateLevels(bad)).toMatch(/lebih besar/);
  });
  it("diskon dibatasi", () => {
    expect(validateLevels([{ level: 1, name: "A", minSpent: 1n, discountBps: 5_000 }])).toMatch(/0–20%/);
  });
  it("diskon tidak boleh turun", () => {
    const bad = L.map((l) => (l.level === 2 ? { ...l, discountBps: 50 } : l));
    expect(validateLevels(bad)).toMatch(/tidak boleh lebih kecil/);
  });
});

it("formatPercentBps", () => {
  expect(formatPercentBps(100)).toBe("1%");
  expect(formatPercentBps(250)).toBe("2,5%");
});

import { describe, expect, it } from "vitest";
import { daysIn, resolvePeriod } from "./periods";

const NOW = new Date("2026-12-08T03:00:00Z"); // 8 Des 10.00 WIB

describe("resolvePeriod", () => {
  it("resolves presets in WIB", () => {
    expect(resolvePeriod({ periode: "7" }, NOW)).toMatchObject({
      fromDay: "2026-12-02",
      toDay: "2026-12-08",
    });
    expect(resolvePeriod({}, NOW)).toMatchObject({ fromDay: "2026-11-09", toDay: "2026-12-08" });
    expect(resolvePeriod({ periode: "bulan-ini" }, NOW)).toMatchObject({
      fromDay: "2026-12-01",
      toDay: "2026-12-08",
    });
    expect(resolvePeriod({ periode: "bulan-lalu" }, NOW)).toMatchObject({
      fromDay: "2026-11-01",
      toDay: "2026-11-30",
    });
  });

  it("orders, clamps and bounds custom ranges", () => {
    expect(resolvePeriod({ dari: "2026-12-20", sampai: "2026-12-01" }, NOW)).toMatchObject({
      fromDay: "2026-12-01",
      toDay: "2026-12-08",
    });
    expect(resolvePeriod({ dari: "2020-01-01", sampai: "2026-12-08" }, NOW).fromDay).toBe("2025-12-07");
    expect(daysIn(resolvePeriod({ periode: "7" }, NOW))).toHaveLength(7);
  });
});

describe("ratePct", () => {
  it("persen satu desimal, null bila penyebut 0", async () => {
    const { ratePct } = await import("./metrics");
    expect(ratePct(1, 3)).toBe(33.3);
    expect(ratePct(0, 0)).toBeNull();
    expect(ratePct(5, 5)).toBe(100);
  });
});

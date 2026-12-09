import { describe, expect, it } from "vitest";
import { formatDateTimeWib, formatDateWib, formatRupiah } from "./format";

describe("formatRupiah (design system §5)", () => {
  it("formats without spaces or decimals, with dot thousand separators", () => {
    expect(formatRupiah(49900n)).toBe("Rp49.900");
    expect(formatRupiah(0n)).toBe("Rp0");
    expect(formatRupiah(1_250_000)).toBe("Rp1.250.000");
    expect(formatRupiah(-12000n)).toBe("-Rp12.000");
  });

  it("handles values beyond Number.MAX_SAFE_INTEGER", () => {
    expect(formatRupiah(9_007_199_254_740_993n)).toBe("Rp9.007.199.254.740.993");
  });
});

describe("WIB dates", () => {
  it("converts UTC to Asia/Jakarta (UTC+7)", () => {
    const d = new Date(Date.UTC(2026, 11, 7, 3, 45));
    expect(formatDateTimeWib(d)).toBe("7 Des 2026, 10.45 WIB");
    expect(formatDateWib(d)).toBe("7 Des 2026");
  });

  it("rolls over to the next day in WIB", () => {
    expect(formatDateTimeWib(new Date(Date.UTC(2026, 11, 31, 18, 5)))).toBe("1 Jan 2027, 01.05 WIB");
  });
});

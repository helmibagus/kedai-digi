/**
 * Mesin harga (PRD v1.4 §14). Modul murni: tanpa I/O, semua uang dalam BigInt rupiah.
 *
 *   Harga jual = Harga supplier IDR + Margin
 *
 * Aturan:
 * - Mode markup: FIXED (rupiah), PERCENT (basis poin, 1000 = 10%), atau CUSTOM (harga tetap).
 *   Urutan prioritas: produk → kategori → default global.
 * - Pembulatan ke atas ke kelipatan `roundingStep` (default Rp100).
 * - Harga lantai: harga supplier IDR + estimasi biaya gateway (QRIS MDR) + margin minimum.
 *   Harga CUSTOM di bawah lantai → produk harus dinonaktifkan sampai ditinjau.
 *   Markup FIXED/PERCENT yang hasilnya di bawah lantai dinaikkan ke lantai.
 * - Kurs non-IDR: rate × (1 + buffer), dibulatkan ke atas ke rupiah penuh.
 * - Perubahan harga supplier > `repriceAlertBps` (default 10%) → butuh review admin.
 */

export type PricingMode = "FIXED" | "PERCENT" | "CUSTOM";

export type PricingRule = { mode: PricingMode; value: bigint };

export type PricingConfig = {
  defaultRule: PricingRule;
  /** Kelipatan pembulatan ke atas (rupiah). */
  roundingStep: bigint;
  /** Margin minimum per unit (rupiah) di atas modal + biaya gateway. */
  minMargin: bigint;
  /** Biaya gateway dalam basis poin dari harga jual (QRIS MDR 0,7% = 70). */
  gatewayFeeBps: bigint;
  /** Biaya gateway tetap per transaksi (rupiah). */
  gatewayFeeFlat: bigint;
  /** Buffer kurs untuk harga non-IDR, basis poin (2% = 200). */
  fxBufferBps: bigint;
  /** Ambang perubahan harga supplier yang memicu review, basis poin (10% = 1000). */
  repriceAlertBps: bigint;
};

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  defaultRule: { mode: "PERCENT", value: 1500n },
  roundingStep: 100n,
  minMargin: 500n,
  gatewayFeeBps: 70n,
  gatewayFeeFlat: 0n,
  fxBufferBps: 200n,
  repriceAlertBps: 1000n,
};

const BPS = 10_000n;

export function ceilDiv(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new RangeError("Pembagi harus positif");
  if (a <= 0n) return -(-a / b);
  return (a + b - 1n) / b;
}

export function roundUpTo(value: bigint, step: bigint): bigint {
  if (step <= 1n) return value;
  return ceilDiv(value, step) * step;
}

/**
 * Konversi harga supplier ke rupiah penuh. `amount` & `rate` berupa string desimal (dari
 * kolom Decimal Prisma) agar tidak ada kehilangan presisi floating point.
 */
export function toIdr(amount: string, currency: string, rate: string | null, fxBufferBps: bigint): bigint {
  const a = parseDecimal(amount);
  if (currency.toUpperCase() === "IDR") return ceilDiv(a.int, a.scale);
  if (!rate) throw new Error(`Kurs ${currency}→IDR belum tersedia`);
  const r = parseDecimal(rate);
  // amount × rate × (1 + buffer)
  const numerator = a.int * r.int * (BPS + fxBufferBps);
  const denominator = a.scale * r.scale * BPS;
  return ceilDiv(numerator, denominator);
}

function parseDecimal(value: string): { int: bigint; scale: bigint } {
  const s = value.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Angka tidak valid: ${value}`);
  const [whole, frac = ""] = s.split(".");
  return { int: BigInt(whole + frac), scale: 10n ** BigInt(frac.length) };
}

/** Estimasi biaya gateway untuk harga jual tertentu. */
export function gatewayFee(price: bigint, config: PricingConfig): bigint {
  return ceilDiv(price * config.gatewayFeeBps, BPS) + config.gatewayFeeFlat;
}

/**
 * Harga terendah yang masih menutup modal + biaya gateway + margin minimum, sudah dibulatkan.
 * Menyelesaikan: price ≥ cost + minMargin + flat + price × feeBps/10000.
 */
export function priceFloor(costIdr: bigint, config: PricingConfig): bigint {
  const fixed = costIdr + config.minMargin + config.gatewayFeeFlat;
  let floor = ceilDiv(fixed * BPS, BPS - config.gatewayFeeBps);
  floor = roundUpTo(floor, config.roundingStep);
  // Jaga-jaga pembulatan biaya gateway: naikkan per step sampai benar-benar memenuhi.
  while (floor - gatewayFee(floor, config) - costIdr < config.minMargin) floor += config.roundingStep;
  return floor;
}

export function resolveRule(
  productRule: PricingRule | null | undefined,
  categoryRule: PricingRule | null | undefined,
  config: PricingConfig,
): PricingRule {
  return productRule ?? categoryRule ?? config.defaultRule;
}

export type PriceResult = {
  sellingPrice: bigint;
  margin: bigint;
  floor: bigint;
  /** true jika harga CUSTOM di bawah lantai → produk harus dinonaktifkan & ditinjau. */
  belowFloor: boolean;
  rule: PricingRule;
};

export function computeSellingPrice(params: {
  costIdr: bigint;
  rule: PricingRule;
  config: PricingConfig;
}): PriceResult {
  const { costIdr, rule, config } = params;
  if (costIdr < 0n) throw new RangeError("Harga supplier tidak boleh negatif");
  const floor = priceFloor(costIdr, config);

  if (rule.mode === "CUSTOM") {
    const sellingPrice = rule.value;
    return { sellingPrice, margin: sellingPrice - costIdr, floor, belowFloor: sellingPrice < floor, rule };
  }

  const raw = rule.mode === "FIXED" ? costIdr + rule.value : costIdr + ceilDiv(costIdr * rule.value, BPS);
  const rounded = roundUpTo(raw, config.roundingStep);
  const sellingPrice = rounded < floor ? floor : rounded;
  return { sellingPrice, margin: sellingPrice - costIdr, floor, belowFloor: false, rule };
}

/** Perubahan harga supplier melewati ambang review? (dibanding harga modal sebelumnya) */
export function needsRepriceReview(
  previousCostIdr: bigint | null,
  nextCostIdr: bigint,
  config: PricingConfig,
) {
  if (previousCostIdr === null || previousCostIdr === 0n) return false;
  const diff = nextCostIdr > previousCostIdr ? nextCostIdr - previousCostIdr : previousCostIdr - nextCostIdr;
  return diff * BPS > previousCostIdr * config.repriceAlertBps;
}

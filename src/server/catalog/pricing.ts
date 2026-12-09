/**
 * Mesin harga (PRD v1.4 §14). Modul murni: tanpa I/O, semua uang dalam BigInt rupiah.
 *
 *   Harga jual = Harga supplier IDR + Margin
 *
 * Aturan:
 * - Mode markup: FIXED (rupiah), PERCENT (basis poin, 1000 = 10%), atau CUSTOM (harga tetap).
 *   Urutan prioritas: produk → kategori → markup global berjenjang menurut modal
 *   (default: < Rp50.000 → 30%, Rp50.000–200.000 → 25%, > Rp200.000 → 20%).
 * - Jenjang dibuat monoton: harga di awal jenjang tidak pernah lebih murah dari harga
 *   tertinggi jenjang sebelumnya, agar produk yang lebih mahal tidak dijual lebih murah.
 * - Pembulatan ke atas ke kelipatan `roundingStep` (default Rp100).
 * - Harga lantai: harga supplier IDR + estimasi biaya gateway (QRIS MDR) + margin minimum.
 *   Harga CUSTOM di bawah lantai → produk harus dinonaktifkan sampai ditinjau.
 *   Markup FIXED/PERCENT yang hasilnya di bawah lantai dinaikkan ke lantai.
 * - Kurs non-IDR: rate × (1 + buffer), dibulatkan ke atas ke rupiah penuh.
 * - Perubahan harga supplier > `repriceAlertBps` (default 10%) → butuh review admin.
 */

export type PricingMode = "FIXED" | "PERCENT" | "CUSTOM";

export type PricingRule = {
  mode: PricingMode;
  value: bigint;
  /** Harga minimum dari aturan (dipakai jenjang global agar harga tetap monoton). */
  minPrice?: bigint;
};

/** Jenjang markup global: berlaku untuk modal ≥ `minCost` sampai jenjang berikutnya. */
export type PricingTier = { minCost: bigint; bps: bigint };

export type PricingConfig = {
  /** Urut naik menurut minCost; jenjang pertama harus minCost 0. */
  tiers: PricingTier[];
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

export const DEFAULT_PRICING_TIERS: PricingTier[] = [
  { minCost: 0n, bps: 3000n },
  { minCost: 50_000n, bps: 2500n },
  { minCost: 200_001n, bps: 2000n },
];

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  tiers: DEFAULT_PRICING_TIERS,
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

const percentPrice = (cost: bigint, bps: bigint) => cost + ceilDiv(cost * bps, BPS);

/** Validasi jenjang: tidak kosong, mulai dari 0, minCost naik, bps 0–50.000. */
export function validateTiers(tiers: PricingTier[]): string | null {
  if (!tiers.length) return "minimal satu jenjang";
  if (tiers[0]!.minCost !== 0n) return "jenjang pertama harus mulai dari Rp0";
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i]!;
    if (t.bps < 0n || t.bps > 50_000n) return "persen markup harus 0–500%";
    if (i > 0 && t.minCost <= tiers[i - 1]!.minCost) return "batas jenjang harus naik";
  }
  return null;
}

/** Aturan markup global untuk modal tertentu (jenjang + harga minimum monoton). */
export function tierRule(costIdr: bigint, tiers: PricingTier[]): PricingRule {
  let index = 0;
  for (let i = 0; i < tiers.length; i++) if (costIdr >= tiers[i]!.minCost) index = i;
  const tier = tiers[index]!;
  if (index === 0) return { mode: "PERCENT", value: tier.bps };
  const prev = tiers[index - 1]!;
  // Harga tertinggi jenjang sebelumnya (modal = batas − 1).
  const minPrice = percentPrice(tier.minCost - 1n, prev.bps);
  return { mode: "PERCENT", value: tier.bps, minPrice };
}

export function resolveRule(
  productRule: PricingRule | null | undefined,
  categoryRule: PricingRule | null | undefined,
  config: PricingConfig,
  costIdr: bigint,
): PricingRule {
  return productRule ?? categoryRule ?? tierRule(costIdr, config.tiers);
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

  let raw = rule.mode === "FIXED" ? costIdr + rule.value : percentPrice(costIdr, rule.value);
  if (rule.minPrice !== undefined && raw < rule.minPrice) raw = rule.minPrice;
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

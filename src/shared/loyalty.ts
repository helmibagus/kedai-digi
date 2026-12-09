/**
 * Level pembeli: makin banyak belanja (bersih, setelah refund), makin besar potongan untuk
 * semua produk. Aman dipakai di browser (tanpa akses database); nilai uang dalam rupiah (bigint).
 */

export type LoyaltyLevel = {
  level: number;
  name: string;
  /** Total belanja bersih minimal untuk mencapai level ini. */
  minSpent: bigint;
  /** Potongan dalam basis poin (100 = 1%). */
  discountBps: number;
};

/** Bentuk level yang aman dikirim ke komponen klien (uang sebagai string). */
export type LevelDto = { level: number; name: string; minSpent: string; discountBps: number };

export function toLevelDto(levels: LoyaltyLevel[]): LevelDto[] {
  return levels.map((l) => ({ ...l, minSpent: l.minSpent.toString() }));
}

/** Level 0: belum mencapai level apa pun. */
export const LEVEL_ZERO: LoyaltyLevel = { level: 0, name: "Pembeli baru", minSpent: 0n, discountBps: 0 };

export const DEFAULT_LOYALTY_LEVELS: LoyaltyLevel[] = [
  { level: 1, name: "Langganan", minSpent: 200_000n, discountBps: 100 },
  { level: 2, name: "Akrab", minSpent: 500_000n, discountBps: 200 },
  { level: 3, name: "Setia", minSpent: 1_000_000n, discountBps: 300 },
  { level: 4, name: "Juragan", minSpent: 2_500_000n, discountBps: 400 },
  { level: 5, name: "Sultan", minSpent: 5_000_000n, discountBps: 500 },
];

/** Batas keras agar salah ketik admin tidak menjual jauh di bawah harga. */
export const MAX_DISCOUNT_BPS = 2_000;

/** Pesan galat (bahasa Indonesia) bila daftar level tidak valid, atau null bila valid. */
export function validateLevels(levels: LoyaltyLevel[]): string | null {
  if (levels.length < 1 || levels.length > 10) return "Jumlah level harus 1–10.";
  for (const [i, l] of levels.entries()) {
    if (l.level !== i + 1) return "Nomor level harus berurutan mulai dari 1.";
    if (!l.name.trim() || l.name.length > 30) return `Nama level ${l.level} wajib diisi (maks. 30 karakter).`;
    if (l.minSpent <= 0n) return `Ambang level ${l.level} harus lebih dari 0.`;
    if (!Number.isInteger(l.discountBps) || l.discountBps < 0 || l.discountBps > MAX_DISCOUNT_BPS)
      return `Diskon level ${l.level} harus 0–${MAX_DISCOUNT_BPS / 100}%.`;
    const prev = levels[i - 1];
    if (prev && l.minSpent <= prev.minSpent) return `Ambang level ${l.level} harus lebih besar dari level ${prev.level}.`;
    if (prev && l.discountBps < prev.discountBps) return `Diskon level ${l.level} tidak boleh lebih kecil dari level ${prev.level}.`;
  }
  return null;
}

export type LoyaltyStatus = {
  spent: bigint;
  current: LoyaltyLevel;
  next: LoyaltyLevel | null;
  /** Kekurangan belanja menuju level berikutnya (0 bila sudah level tertinggi). */
  toNext: bigint;
  /** Progres 0–1 dari ambang level sekarang ke level berikutnya. */
  progress: number;
};

export function loyaltyStatus(spent: bigint, levels: LoyaltyLevel[]): LoyaltyStatus {
  const s = spent < 0n ? 0n : spent;
  let current = LEVEL_ZERO;
  for (const l of levels) if (s >= l.minSpent) current = l;
  const next = levels.find((l) => l.level === current.level + 1) ?? null;
  if (!next) return { spent: s, current, next: null, toNext: 0n, progress: 1 };
  const span = next.minSpent - current.minSpent;
  const done = s - current.minSpent;
  // Satu desimal per mil cukup untuk lebar progress bar.
  const progress = span > 0n ? Number((done * 1000n) / span) / 1000 : 0;
  return { spent: s, current, next, toNext: next.minSpent - s, progress: Math.min(1, Math.max(0, progress)) };
}

/**
 * Harga per item setelah diskon level. Potongan dibulatkan ke bawah (rupiah penuh) dan
 * harga tidak pernah turun di bawah `floor` (modal + margin minimum): produk bermargin
 * tipis mendapat potongan lebih kecil, bukan dijual rugi.
 */
export function levelUnitPrice(listPrice: bigint, discountBps: number, floor: bigint): bigint {
  if (discountBps <= 0 || listPrice <= floor) return listPrice;
  const discounted = listPrice - (listPrice * BigInt(discountBps)) / 10_000n;
  return discounted < floor ? floor : discounted;
}

/** "1%" / "2,5%" */
export function formatPercentBps(bps: number): string {
  return `${(bps / 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;
}

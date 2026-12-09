import "server-only";
import { z } from "zod";
import { db } from "@/server/db";

/**
 * Konfigurasi pembayaran (PRD 7.5) di SiteSetting "payment". Deposit QRIS hanya aktif bila
 * `qrisEnabled` DAN gateway terpasang. Batas per transaksi & harian membatasi kerugian
 * bila deteksi pembayaran gateway bermasalah.
 */
const schema = z
  .object({
    qrisEnabled: z.boolean(),
    minDeposit: z.union([z.string().regex(/^\d+$/), z.number().int()]).transform((v) => BigInt(v)),
    maxDeposit: z.union([z.string().regex(/^\d+$/), z.number().int()]).transform((v) => BigInt(v)),
    expirationMinutes: z.number().int().min(5).max(1440),
    dailyMaxPerUser: z.union([z.string().regex(/^\d+$/), z.number().int()]).transform((v) => BigInt(v)),
    maxOpenPerUser: z.number().int().min(1).max(10),
    feePerTransaction: z.union([z.string().regex(/^\d+$/), z.number().int()]).transform((v) => BigInt(v)),
  })
  .partial();

export type PaymentConfig = {
  qrisEnabled: boolean;
  minDeposit: bigint;
  maxDeposit: bigint;
  expirationMinutes: number;
  /** Total deposit (dibayar + menunggu) per pelanggan per hari WIB. */
  dailyMaxPerUser: bigint;
  /** Maksimal deposit yang menunggu pembayaran sekaligus per pelanggan. */
  maxOpenPerUser: number;
  /** Biaya gateway per transaksi terbayar (dicatat di Payment.fee). */
  feePerTransaction: bigint;
};

export const DEFAULT_PAYMENT_CONFIG: PaymentConfig = {
  qrisEnabled: false,
  minDeposit: 10_000n,
  maxDeposit: 1_000_000n,
  expirationMinutes: 30,
  dailyMaxPerUser: 3_000_000n,
  maxOpenPerUser: 3,
  feePerTransaction: 100n,
};

export const PAYMENT_SETTING_KEY = "payment";

export async function getPaymentConfig(): Promise<PaymentConfig> {
  const row = await db.siteSetting.findUnique({ where: { key: PAYMENT_SETTING_KEY } });
  const parsed = schema.safeParse(row?.value ?? {});
  return { ...DEFAULT_PAYMENT_CONFIG, ...(parsed.success ? stripUndefined(parsed.data) : {}) };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export const DEPOSIT_PRESETS = [10_000n, 25_000n, 50_000n, 100_000n, 250_000n, 500_000n, 1_000_000n];

/** Validasi nominal deposit: bulat rupiah, di dalam batas min–maks. */
export function validateDepositAmount(raw: string, config: PaymentConfig): bigint | string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits || digits.length > 12) return "Masukkan nominal deposit.";
  const amount = BigInt(digits);
  if (amount < config.minDeposit) return `Minimal deposit Rp${config.minDeposit.toLocaleString("id-ID")}.`;
  if (amount > config.maxDeposit) return `Maksimal deposit Rp${config.maxDeposit.toLocaleString("id-ID")}.`;
  return amount;
}

/** Validasi konfigurasi pembayaran; string = pesan galat. */
export function validatePaymentConfig(c: PaymentConfig): string | null {
  if (c.minDeposit < 1_000n) return "Minimum deposit paling kecil Rp1.000.";
  if (c.maxDeposit < c.minDeposit) return "Maksimum per transaksi harus ≥ minimum.";
  if (c.dailyMaxPerUser < c.maxDeposit) return "Batas harian harus ≥ maksimum per transaksi.";
  if (c.maxDeposit > 100_000_000n || c.dailyMaxPerUser > 500_000_000n) return "Batas terlalu besar.";
  if (c.feePerTransaction >= c.minDeposit)
    return "Biaya per transaksi harus lebih kecil dari minimum deposit.";
  if (c.expirationMinutes < 5 || c.expirationMinutes > 1440) return "Masa berlaku 5–1440 menit.";
  if (c.maxOpenPerUser < 1 || c.maxOpenPerUser > 10) return "Deposit terbuka per pelanggan 1–10.";
  return null;
}

import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";

/**
 * Konfigurasi pembayaran (PRD 7.5) di SiteSetting "payment". QRIS tetap nonaktif sampai
 * payment gateway terhubung (Phase 4); deposit belum bisa dibuat sebelum itu.
 */
const schema = z
  .object({
    qrisEnabled: z.boolean(),
    minDeposit: z.union([z.string().regex(/^\d+$/), z.number().int()]).transform((v) => BigInt(v)),
    maxDeposit: z.union([z.string().regex(/^\d+$/), z.number().int()]).transform((v) => BigInt(v)),
    expirationMinutes: z.number().int().min(5).max(1440),
  })
  .partial();

export type PaymentConfig = {
  qrisEnabled: boolean;
  minDeposit: bigint;
  maxDeposit: bigint;
  expirationMinutes: number;
};

export const DEFAULT_PAYMENT_CONFIG: PaymentConfig = {
  qrisEnabled: false,
  minDeposit: 10_000n,
  maxDeposit: 5_000_000n,
  expirationMinutes: 30,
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

export const DEPOSIT_PRESETS = [25_000n, 50_000n, 100_000n, 250_000n, 500_000n, 1_000_000n];

/** Validasi nominal deposit: bulat rupiah, di dalam batas min–maks. */
export function validateDepositAmount(raw: string, config: PaymentConfig): bigint | string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits || digits.length > 12) return "Masukkan nominal deposit.";
  const amount = BigInt(digits);
  if (amount < config.minDeposit) return `Minimal deposit Rp${config.minDeposit.toLocaleString("id-ID")}.`;
  if (amount > config.maxDeposit) return `Maksimal deposit Rp${config.maxDeposit.toLocaleString("id-ID")}.`;
  return amount;
}

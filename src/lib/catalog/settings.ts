import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { DEFAULT_PRICING_CONFIG, type PricingConfig } from "./pricing";

/**
 * Pengaturan harga di SiteSetting "pricing" (dapat diubah admin). Nilai disimpan sebagai
 * string agar BigInt aman di JSON.
 */
const bigintString = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
  .transform((v) => BigInt(v));

const pricingSettingSchema = z
  .object({
    defaultMode: z.enum(["FIXED", "PERCENT", "CUSTOM"]),
    defaultValue: bigintString,
    roundingStep: bigintString,
    minMargin: bigintString,
    gatewayFeeBps: bigintString,
    gatewayFeeFlat: bigintString,
    fxBufferBps: bigintString,
    repriceAlertBps: bigintString,
  })
  .partial();

export const PRICING_SETTING_KEY = "pricing";

export async function getPricingConfig(): Promise<PricingConfig> {
  const row = await db.siteSetting.findUnique({ where: { key: PRICING_SETTING_KEY } });
  const parsed = pricingSettingSchema.safeParse(row?.value ?? {});
  const v = parsed.success ? parsed.data : {};
  const d = DEFAULT_PRICING_CONFIG;
  return {
    defaultRule: {
      mode: v.defaultMode ?? d.defaultRule.mode,
      value: v.defaultValue ?? d.defaultRule.value,
    },
    roundingStep: v.roundingStep ?? d.roundingStep,
    minMargin: v.minMargin ?? d.minMargin,
    gatewayFeeBps: v.gatewayFeeBps ?? d.gatewayFeeBps,
    gatewayFeeFlat: v.gatewayFeeFlat ?? d.gatewayFeeFlat,
    fxBufferBps: v.fxBufferBps ?? d.fxBufferBps,
    repriceAlertBps: v.repriceAlertBps ?? d.repriceAlertBps,
  };
}

/** Kurs terbaru ke IDR untuk mata uang tertentu (null bila belum ada). */
export async function latestFxRate(currency: string): Promise<string | null> {
  if (currency.toUpperCase() === "IDR") return "1";
  const row = await db.exchangeRate.findFirst({
    where: { baseCurrency: currency.toUpperCase(), quoteCurrency: "IDR", effectiveAt: { lte: new Date() } },
    orderBy: { effectiveAt: "desc" },
  });
  return row ? row.rate.toString() : null;
}

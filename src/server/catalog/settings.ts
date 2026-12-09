import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { readSiteSetting, saveSiteSettings } from "@/server/ops/site-settings";
import { db } from "@/server/db";
import { DEFAULT_PRICING_CONFIG, validateTiers, type PricingConfig, type PricingTier } from "./pricing";

/**
 * Pengaturan harga di SiteSetting "pricing" (dapat diubah admin). Nilai disimpan sebagai
 * string agar BigInt aman di JSON.
 */
const bigintString = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
  .transform((v) => BigInt(v));

const pricingSettingSchema = z
  .object({
    tiers: z.array(z.object({ minCost: bigintString, bps: bigintString })),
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
  const tiers: PricingTier[] | undefined = v.tiers && !validateTiers(v.tiers) ? v.tiers : undefined;
  return {
    tiers: tiers ?? d.tiers,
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

/** Simpan markup berjenjang (bagian lain pengaturan harga tetap). */
export async function savePricingTiers(tiers: PricingTier[], actorId: string) {
  const before = (await getPricingConfig()).tiers;
  const show = (ts: PricingTier[]) =>
    ts.map((t) => ({ minCost: t.minCost.toString(), bps: t.bps.toString() }));
  const current = await readSiteSetting(PRICING_SETTING_KEY);
  await saveSiteSettings({
    actorId,
    settings: [
      { key: PRICING_SETTING_KEY, value: { ...current, tiers: show(tiers) } as Prisma.InputJsonValue },
    ],
    audit: {
      action: "pricing.tiers.update",
      entityId: PRICING_SETTING_KEY,
      before: { tiers: show(before) },
      after: { tiers: show(tiers) },
    },
  });
}

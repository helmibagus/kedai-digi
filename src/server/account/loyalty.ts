import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getPricingConfig } from "@/server/catalog/settings";
import { db } from "@/server/db";
import { readSiteSetting, saveSiteSettings } from "@/server/ops/site-settings";
import {
  DEFAULT_LOYALTY_LEVELS,
  levelUnitPrice,
  loyaltyStatus,
  validateLevels,
  type LoyaltyLevel,
  type LoyaltyStatus,
} from "@/shared/loyalty";

/**
 * Level pembeli (diskon berdasarkan total belanja). Ambang & diskon disimpan di SiteSetting
 * "loyalty" agar admin bisa mengubahnya tanpa deploy; uang disimpan sebagai string di JSON.
 */
export const LOYALTY_SETTING_KEY = "loyalty";
/** Tag cache untuk tampilan publik level (beranda); diperbarui saat admin menyimpan. */
export const LOYALTY_TAG = "loyalty";

const settingSchema = z.object({
  enabled: z.boolean().default(true),
  levels: z
    .array(
      z.object({
        level: z.number().int(),
        name: z.string(),
        minSpent: z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]).transform((v) => BigInt(v)),
        discountBps: z.number().int(),
      }),
    )
    .optional(),
});

export type LoyaltyConfig = { enabled: boolean; levels: LoyaltyLevel[] };

export async function getLoyaltyConfig(): Promise<LoyaltyConfig> {
  const row = await db.siteSetting.findUnique({ where: { key: LOYALTY_SETTING_KEY } }).catch(() => null);
  const parsed = settingSchema.safeParse(row?.value ?? {});
  if (!parsed.success) return { enabled: true, levels: DEFAULT_LOYALTY_LEVELS };
  const levels = parsed.data.levels && !validateLevels(parsed.data.levels) ? parsed.data.levels : DEFAULT_LOYALTY_LEVELS;
  return { enabled: parsed.data.enabled, levels };
}

export async function saveLoyaltyConfig(config: LoyaltyConfig, actorId: string) {
  const err = validateLevels(config.levels);
  if (err) throw new RangeError(err);
  const show = (c: LoyaltyConfig) => ({
    enabled: c.enabled,
    levels: c.levels.map((l) => ({ ...l, minSpent: l.minSpent.toString() })),
  });
  const before = await getLoyaltyConfig();
  const current = await readSiteSetting(LOYALTY_SETTING_KEY);
  await saveSiteSettings({
    actorId,
    settings: [{ key: LOYALTY_SETTING_KEY, value: { ...current, ...show(config) } as Prisma.InputJsonValue }],
    audit: { action: "loyalty.update", entityId: LOYALTY_SETTING_KEY, before: show(before), after: show(config) },
  });
}

/**
 * Total belanja bersih: nilai item yang terkirim (selesai / sebagian) dikurangi refund yang
 * sudah dikembalikan ke saldo. Pesanan gagal, dibatalkan, atau masih diproses tidak dihitung.
 */
export async function getNetSpent(userId: string, client: Prisma.TransactionClient | typeof db = db): Promise<bigint> {
  const rows = await client.$queryRaw<{ spent: bigint | null }[]>`
    SELECT (
      COALESCE((
        SELECT SUM(oi."unitPrice" * oi."quantity")
        FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
        WHERE o."userId" = ${userId}::uuid AND oi."status" IN ('COMPLETED', 'PARTIAL')
      ), 0)
      -
      COALESCE((
        SELECT SUM(r."amount")
        FROM "Refund" r
        JOIN "OrderItem" oi ON oi."id" = r."orderItemId"
        JOIN "Order" o ON o."id" = oi."orderId"
        WHERE o."userId" = ${userId}::uuid AND oi."status" IN ('COMPLETED', 'PARTIAL') AND r."status" = 'COMPLETED'
      ), 0)
    )::bigint AS spent`;
  const spent = rows[0]?.spent ?? 0n;
  return spent > 0n ? spent : 0n;
}

export type UserLoyalty = LoyaltyStatus & { enabled: boolean; levels: LoyaltyLevel[] };

export async function getUserLoyalty(userId: string): Promise<UserLoyalty> {
  const [config, spent] = await Promise.all([getLoyaltyConfig(), getNetSpent(userId)]);
  const status = loyaltyStatus(spent, config.levels);
  // Program dimatikan: level tetap terlihat, diskon tidak berlaku.
  return { ...status, enabled: config.enabled, levels: config.levels };
}

/** Diskon (bps) yang berlaku untuk pembeli saat ini; 0 bila program dimatikan. */
export function activeDiscountBps(loyalty: Pick<UserLoyalty, "enabled" | "current">): number {
  return loyalty.enabled ? loyalty.current.discountBps : 0;
}

/** Level untuk halaman publik (di-cache; diperbarui lewat LOYALTY_TAG). */
export async function getPublicLoyaltyConfig(): Promise<LoyaltyConfig> {
  "use cache";
  cacheTag(LOYALTY_TAG);
  cacheLife("hours");
  return getLoyaltyConfig();
}

/**
 * Harga level per produk (id → harga per item setelah potongan) untuk ditampilkan di kartu
 * produk. Memakai aturan yang sama dengan checkout: tidak di bawah modal + margin minimum.
 */
export async function levelPricesFor(
  products: { id: string; sellingPrice: bigint }[],
  discountBps: number,
): Promise<Map<string, bigint>> {
  const out = new Map<string, bigint>();
  if (discountBps <= 0 || !products.length) return out;
  const [pricing, costs] = await Promise.all([
    getPricingConfig(),
    db.supplierProduct.groupBy({
      by: ["productId"],
      where: { productId: { in: products.map((p) => p.id) }, isAvailable: true, costIdr: { not: null } },
      _min: { costIdr: true },
    }),
  ]);
  const costOf = new Map(costs.map((c) => [c.productId, c._min.costIdr]));
  for (const p of products) {
    const cost = costOf.get(p.id);
    if (cost === undefined || cost === null) continue;
    const price = levelUnitPrice(p.sellingPrice, discountBps, cost + pricing.minMargin);
    if (price < p.sellingPrice) out.set(p.id, price);
  }
  return out;
}

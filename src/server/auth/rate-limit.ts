import "server-only";
import { db } from "@/server/db";

/**
 * Rate limit fixed-window berbasis PostgreSQL (tabel RateLimitBucket), atomic lewat
 * satu statement upsert. Cukup untuk MVP; bisa diganti Upstash Redis tanpa mengubah API.
 * Batas awal mengikuti PRD 19.1 dan nantinya dapat diatur dari SiteSetting.
 */
export const RATE_LIMITS = {
  loginPerAccount: { limit: 5, windowSec: 15 * 60 },
  loginPerIp: { limit: 5 * 4, windowSec: 15 * 60 },
  registerPerIp: { limit: 5, windowSec: 60 * 60 },
  forgotPasswordPerEmail: { limit: 3, windowSec: 60 * 60 },
  resendVerificationPerEmail: { limit: 3, windowSec: 60 * 60 },
  twoFactorPerUser: { limit: 5, windowSec: 15 * 60 },
  // PRD 19: batas transaksi per pengguna.
  ordersPerUser: { limit: 30, windowSec: 60 * 60 },
  depositsPerUser: { limit: 10, windowSec: 60 * 60 },
  revealPerUser: { limit: 30, windowSec: 60 * 60 },
} as const;

export type RateLimitRule = { limit: number; windowSec: number };

export type RateLimitResult = { ok: boolean; remaining: number; resetAt: Date };

export async function hit(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  const rows = await db.$queryRaw<Array<{ count: number; resetAt: Date }>>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt", "updatedAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${rule.windowSec}), now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."resetAt" <= now() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= now()
        THEN now() + make_interval(secs => ${rule.windowSec}) ELSE "RateLimitBucket"."resetAt" END,
      "updatedAt" = now()
    RETURNING "count", "resetAt"`;
  const row = rows[0]!;
  return {
    ok: row.count <= rule.limit,
    remaining: Math.max(0, rule.limit - row.count),
    resetAt: row.resetAt,
  };
}

/** Lihat status tanpa menambah hitungan. */
export async function peek(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  const row = await db.rateLimitBucket.findUnique({ where: { key } });
  if (!row || row.resetAt <= new Date()) {
    return { ok: true, remaining: rule.limit, resetAt: new Date() };
  }
  return { ok: row.count < rule.limit, remaining: Math.max(0, rule.limit - row.count), resetAt: row.resetAt };
}

export async function reset(key: string): Promise<void> {
  await db.rateLimitBucket.deleteMany({ where: { key } });
}

/**
 * Klaim sekali pakai: true jika `key` belum pernah diklaim dalam `ttlSec`.
 * Dipakai untuk anti-replay kode TOTP.
 */
export async function claimOnce(key: string, ttlSec: number): Promise<boolean> {
  const res = await hit(`once:${key}`, { limit: 1, windowSec: ttlSec });
  return res.ok;
}

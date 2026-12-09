import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/server/db";

/**
 * Kunci sederhana berbasis lease di SiteSetting, untuk pekerjaan yang tidak boleh berjalan
 * dua kali bersamaan (sinkron supplier, terjemahan AI). Atomik lewat INSERT … ON CONFLICT
 * … WHERE; lease kedaluwarsa sendiri bila proses mati di tengah jalan. Waktu dibandingkan
 * memakai jam aplikasi, bukan now() database, agar selisih jam server tidak berpengaruh.
 */
export async function acquireLease(key: string, leaseMs: number): Promise<string | null> {
  const owner = randomUUID();
  const now = new Date();
  const value = JSON.stringify({ owner, until: new Date(now.getTime() + leaseMs).toISOString() });
  const rows = await db.$queryRaw<Array<{ key: string }>>`
    INSERT INTO "SiteSetting" ("key", "value", "updatedAt")
    VALUES (${key}, ${value}::jsonb, ${now})
    ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = EXCLUDED."updatedAt"
    WHERE ("SiteSetting"."value"->>'until')::timestamptz < ${now}
    RETURNING "key"`;
  return rows.length ? owner : null;
}

export async function releaseLease(key: string, owner: string) {
  await db.$executeRaw`
    DELETE FROM "SiteSetting" WHERE "key" = ${key} AND "value"->>'owner' = ${owner}`;
}

import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { pgPoolConfig } from "@/server/database-url";
import { env } from "@/server/env";

/**
 * Prisma client tunggal, dibuat saat pertama kali dipakai (bukan saat import) agar
 * `next build` tidak membutuhkan koneksi database.
 *
 * Di Supabase, DATABASE_URL memakai transaction pooler (port 6543) untuk runtime
 * serverless; migrasi memakai DIRECT_URL (lihat prisma.config.ts).
 */
const globalForPrisma = globalThis as unknown as { __kdPrisma?: PrismaClient };

function getClient(): PrismaClient {
  if (!globalForPrisma.__kdPrisma) {
    const adapter = new PrismaPg(pgPoolConfig(env().DATABASE_URL));
    globalForPrisma.__kdPrisma = new PrismaClient({
      adapter,
      log: env().NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });
  }
  return globalForPrisma.__kdPrisma;
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient();
    const value = Reflect.get(client, prop);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

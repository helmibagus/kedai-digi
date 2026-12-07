import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Prisma CLI config.
 *
 * - DIRECT_URL: koneksi langsung (port 5432) untuk migrasi. Di Supabase, pakai
 *   "Direct connection" atau "Session pooler", bukan transaction pooler.
 * - Runtime aplikasi memakai DATABASE_URL lewat driver adapter (src/lib/db.ts).
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});

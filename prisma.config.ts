import "dotenv/config";
import { defineConfig } from "prisma/config";
import { migrationDatabaseUrl } from "./src/server/database-url";

/**
 * Prisma CLI config.
 *
 * - DIRECT_URL: koneksi langsung (port 5432) untuk migrasi. Di Supabase, pakai
 *   "Direct connection" atau "Session pooler", bukan transaction pooler.
 * - Runtime aplikasi memakai DATABASE_URL lewat driver adapter (src/server/db.ts).
 * - Tanpa keduanya, dipakai variabel integrasi Supabase–Vercel (src/server/database-url.ts).
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: migrationDatabaseUrl() ?? "",
  },
});

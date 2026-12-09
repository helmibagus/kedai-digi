import "server-only";
import { db } from "@/server/db";

/** Cek koneksi database untuk /api/health. Melempar error bila tidak bisa dihubungi. */
export async function pingDatabase(): Promise<void> {
  await db.$queryRaw`SELECT 1`;
}

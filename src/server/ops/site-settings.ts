import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";

/**
 * Simpan satu atau beberapa baris SiteSetting sekaligus beserta satu entri AuditLog,
 * dalam satu transaksi. Dipakai semua pengaturan admin yang bisa diubah tanpa deploy.
 */
export async function saveSiteSettings(input: {
  actorId: string;
  settings: Array<{ key: string; value: Prisma.InputJsonValue }>;
  audit: { action: string; entityId: string; before?: unknown; after?: unknown };
}) {
  await db.$transaction(async (tx) => {
    for (const { key, value } of input.settings) {
      await tx.siteSetting.upsert({
        where: { key },
        create: { key, value, updatedById: input.actorId },
        update: { value, updatedById: input.actorId },
      });
    }
    await writeAuditLog({ tx, actorId: input.actorId, entityType: "SiteSetting", ...input.audit });
  });
}

/** Nilai mentah SiteSetting (untuk digabung dengan perubahan sebagian). */
export async function readSiteSetting(key: string): Promise<Record<string, unknown>> {
  const row = await db.siteSetting.findUnique({ where: { key } });
  return (row?.value as Record<string, unknown> | null) ?? {};
}

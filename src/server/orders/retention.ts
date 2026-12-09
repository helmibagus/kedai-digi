import "server-only";
import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";
import { getBusinessUncached } from "@/server/legal/business";

/**
 * Hapus data akun pesanan (ciphertext) yang melewati masa simpan (PRD 6.6). Metadata pesanan,
 * petunjuk tersamar, dan log akses tetap ada; halaman pesanan menampilkan "sudah dihapus".
 * Masa simpan diatur di Admin → Pengaturan → Identitas usaha. Belum diatur → tidak ada yang dihapus.
 */
export async function purgeExpiredDeliveries(opts: { retentionDays?: number | null; now?: Date } = {}) {
  const days =
    opts.retentionDays !== undefined
      ? opts.retentionDays
      : (await getBusinessUncached()).deliveryRetentionDays;
  if (!days) return { skipped: true as const, purged: 0, itemCount: 0 };
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - days * 86_400_000);
  const r = await db.deliveryPayload.updateMany({
    where: { purgedAt: null, ciphertext: { not: null }, createdAt: { lt: cutoff } },
    data: { ciphertext: null, purgedAt: now },
  });
  if (r.count > 0) {
    await writeAuditLog({
      actorId: null,
      action: "delivery.purge",
      entityType: "DeliveryPayload",
      after: { purged: r.count, retentionDays: days, cutoff: cutoff.toISOString() },
    });
  }
  return { skipped: false as const, purged: r.count, itemCount: r.count };
}

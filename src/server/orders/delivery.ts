import "server-only";
import { assertActorCan } from "@/server/auth/actor";
import { writeAuditLog } from "@/server/audit";
import { decryptSecret } from "@/server/crypto";
import { db } from "@/server/db";
import { deliveryContext, type DeliveryData } from "./fulfillment";

export class DeliveryAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryAccessError";
  }
}

/**
 * Buka data pesanan (PRD 6.6):
 * - Pemilik pesanan: boleh, setiap pembukaan dicatat di DeliveryAccessLog.
 * - SUPER_ADMIN (mode "support"): pemanggil WAJIB sudah memverifikasi re-auth; alasan
 *   wajib, dicatat di DeliveryAccessLog + AuditLog.
 * - Selain itu ditolak, termasuk admin lain.
 */
export async function revealDelivery(input: {
  orderItemId: string;
  viewerId: string;
  mode: "owner" | "support";
  reason?: string;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<DeliveryData> {
  const payload = await db.deliveryPayload.findUnique({
    where: { orderItemId: input.orderItemId },
    select: {
      id: true,
      ciphertext: true,
      purgedAt: true,
      orderItem: { select: { order: { select: { userId: true, orderNumber: true } } } },
    },
  });
  if (!payload) throw new DeliveryAccessError("Data pesanan belum tersedia");
  if (input.mode === "owner" && payload.orderItem.order.userId !== input.viewerId)
    throw new DeliveryAccessError("Tidak diizinkan");
  if (input.mode === "support") {
    if (!(input.reason && input.reason.trim().length >= 10))
      throw new DeliveryAccessError("Alasan wajib diisi");
    try {
      await assertActorCan(input.viewerId, "delivery.reveal");
    } catch {
      throw new DeliveryAccessError("Tidak diizinkan");
    }
  }
  if (!payload.ciphertext || payload.purgedAt)
    throw new DeliveryAccessError("Data sudah dihapus sesuai masa retensi");

  const data = JSON.parse(
    decryptSecret(payload.ciphertext, deliveryContext(input.orderItemId)),
  ) as DeliveryData;
  await db.$transaction(async (tx) => {
    await tx.deliveryAccessLog.create({
      data: {
        deliveryPayloadId: payload.id,
        userId: input.viewerId,
        reason: input.mode === "support" ? input.reason!.trim().slice(0, 300) : null,
        ip: input.ip?.slice(0, 64) ?? null,
        userAgent: input.userAgent?.slice(0, 300) ?? null,
      },
    });
    if (input.mode === "support") {
      await writeAuditLog({
        tx,
        actorId: input.viewerId,
        action: "delivery.reveal",
        entityType: "OrderItem",
        entityId: input.orderItemId,
        reason: input.reason!.trim().slice(0, 300),
        after: { orderNumber: payload.orderItem.order.orderNumber },
      });
    }
  });
  return data;
}

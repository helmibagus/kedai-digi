"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { hit, RATE_LIMITS } from "@/server/auth/rate-limit";
import { requireUser } from "@/server/auth/session";
import { getLogger } from "@/server/observability/logger";
import { redirect } from "next/navigation";
import { cancelDirectOrder } from "@/server/orders/direct-qris";
import { DeliveryAccessError, revealDelivery } from "@/server/orders/delivery";

const log = getLogger({ module: "delivery-reveal" });

export type RevealResult =
  | { ok: true; accounts: string[]; files: Array<{ id: string; name: string; size: number | null }> }
  | { ok: false; error: string };

/** Pemilik pesanan membuka data pesanannya; setiap pembukaan tercatat (PRD 6.6). */
export async function revealDeliveryAction(orderItemId: string): Promise<RevealResult> {
  const user = await requireUser("/dashboard/pesanan");
  if (!z.string().uuid().safeParse(orderItemId).success) return { ok: false, error: "Tidak valid" };
  const limit = await hit(`reveal:${user.id}`, RATE_LIMITS.revealPerUser);
  if (!limit.ok) return { ok: false, error: "Terlalu sering membuka data. Coba lagi dalam 1 jam." };
  const h = await headers();
  try {
    const data = await revealDelivery({
      orderItemId,
      viewerId: user.id,
      mode: "owner",
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip"),
      userAgent: h.get("user-agent"),
    });
    return { ok: true, accounts: data.accounts, files: data.files };
  } catch (error) {
    if (error instanceof DeliveryAccessError) return { ok: false, error: error.message };
    log.error({ err: error, orderItemId }, "gagal membuka data pesanan");
    return { ok: false, error: "Data tidak bisa dibuka. Coba lagi atau hubungi CS." };
  }
}

/** Batalkan pesanan QRIS langsung yang belum dibayar (tagihan QRIS-nya ikut dibatalkan). */
export async function cancelQrisOrderAction(formData: FormData) {
  const user = await requireUser("/dashboard/pesanan");
  const orderNumber = String(formData.get("orderNumber") ?? "");
  if (!/^KD-\d{6}-[A-Z2-9]{6}$/.test(orderNumber)) redirect("/dashboard/pesanan");
  await cancelDirectOrder(orderNumber, user.id);
  redirect(`/dashboard/pesanan/${orderNumber}`);
}

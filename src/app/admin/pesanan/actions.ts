"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { verifyReauthentication } from "@/lib/auth/reauth";
import { requirePermissionOrThrow } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getLogger } from "@/lib/observability/logger";
import { failUnknownItem, linkSupplierOrder, manualRefund, OrderAdminError } from "@/lib/orders/admin";
import { DeliveryAccessError, revealDelivery } from "@/lib/orders/delivery";
import { approveRefundRequest, rejectRefundRequest, requestRefund } from "@/lib/orders/refund-requests";
import { syncOrderItem } from "@/lib/orders/fulfillment";
import { RefundError } from "@/lib/wallet/operations";

const log = getLogger({ module: "admin-orders" });
const uuid = z.string().uuid();

async function orderNumberOf(itemId: string): Promise<string> {
  const item = await db.orderItem.findUnique({
    where: { id: itemId },
    select: { order: { select: { orderNumber: true } } },
  });
  if (!item) redirect("/admin/pesanan");
  return item.order.orderNumber;
}

const back = (orderNumber: string, pesan: string): never =>
  redirect(`/admin/pesanan/${orderNumber}?pesan=${encodeURIComponent(pesan)}`);

async function reauth(userId: string, formData: FormData, orderNumber: string) {
  const r = await verifyReauthentication(userId, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok) back(orderNumber, r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal");
}

/** Ambil status terbaru dari supplier sekarang (tanpa menunggu jadwal). */
export async function syncItemAction(formData: FormData) {
  await requirePermissionOrThrow("orders.view");
  const id = uuid.parse(formData.get("itemId"));
  const orderNumber = await orderNumberOf(id);
  const r = await syncOrderItem(id, { force: true });
  back(orderNumber, r === "error" ? "sync-gagal" : r === "skipped" ? "sync-lewati" : "sync-ok");
}

export async function linkSupplierOrderAction(formData: FormData) {
  const user = await requirePermissionOrThrow("refund.process");
  const id = uuid.parse(formData.get("itemId"));
  const orderNumber = await orderNumberOf(id);
  await reauth(user.id, formData, orderNumber);
  try {
    await linkSupplierOrder({
      orderItemId: id,
      externalOrderId: String(formData.get("externalOrderId") ?? ""),
      actorId: user.id,
    });
  } catch (error) {
    if (error instanceof OrderAdminError) back(orderNumber, error.message);
    throw error;
  }
  back(orderNumber, "terhubung");
}

export async function failUnknownAction(formData: FormData) {
  const user = await requirePermissionOrThrow("refund.process");
  const id = uuid.parse(formData.get("itemId"));
  const orderNumber = await orderNumberOf(id);
  const note = String(formData.get("note") ?? "").trim();
  if (note.length < 5) back(orderNumber, "Tulis catatan pengecekan (minimal 5 karakter).");
  await reauth(user.id, formData, orderNumber);
  try {
    await failUnknownItem({ orderItemId: id, actorId: user.id, note: note.slice(0, 300) });
  } catch (error) {
    if (error instanceof OrderAdminError) back(orderNumber, error.message);
    throw error;
  }
  back(orderNumber, "gagal-refund");
}

const refundSchema = z.object({
  itemId: uuid,
  amount: z
    .string()
    .transform((v) => v.replace(/[^\d]/g, ""))
    .pipe(z.string().regex(/^\d{1,10}$/))
    .transform((v) => BigInt(v)),
  reason: z.string().trim().min(5).max(300),
  requestKey: uuid,
});

export async function manualRefundAction(formData: FormData) {
  const user = await requirePermissionOrThrow("refund.process");
  const id = uuid.parse(formData.get("itemId"));
  const orderNumber = await orderNumberOf(id);
  const parsed = refundSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(orderNumber, "Isi nominal dan alasan refund (minimal 5 karakter).");
  await reauth(user.id, formData, orderNumber);
  try {
    const r = await manualRefund({
      orderItemId: id,
      amount: parsed.data!.amount,
      reason: parsed.data!.reason,
      actorId: user.id,
      requestKey: parsed.data!.requestKey,
    });
    back(orderNumber, r.applied ? "refund-ok" : "refund-ganda");
  } catch (error) {
    if (error instanceof RefundError) back(orderNumber, error.message);
    throw error;
  }
}

/** SUPPORT (dan staf lain) mengajukan refund; saldo belum berubah sampai disetujui. */
export async function requestRefundAction(formData: FormData) {
  const user = await requirePermissionOrThrow("refund.request");
  const id = uuid.parse(formData.get("itemId"));
  const orderNumber = await orderNumberOf(id);
  const parsed = refundSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) back(orderNumber, "Isi nominal dan alasan refund (minimal 5 karakter).");
  try {
    const r = await requestRefund({
      orderItemId: id,
      amount: parsed.data!.amount,
      reason: parsed.data!.reason,
      actorId: user.id,
      requestKey: parsed.data!.requestKey,
    });
    back(orderNumber, r.created ? "refund-diajukan" : "refund-ganda");
  } catch (error) {
    if (error instanceof RefundError) back(orderNumber, error.message);
    throw error;
  }
}

/** Setujui pengajuan refund (orang berbeda dari pengaju, re-auth). */
export async function approveRefundAction(formData: FormData) {
  const user = await requirePermissionOrThrow("refund.process");
  const refundId = uuid.parse(formData.get("refundId"));
  const orderNumber = await orderNumberOf(uuid.parse(formData.get("itemId")));
  await reauth(user.id, formData, orderNumber);
  try {
    await approveRefundRequest(refundId, user.id);
    back(orderNumber, "refund-ok");
  } catch (error) {
    if (error instanceof RefundError) back(orderNumber, error.message);
    throw error;
  }
}

export async function rejectRefundAction(formData: FormData) {
  const user = await requirePermissionOrThrow("refund.process");
  const refundId = uuid.parse(formData.get("refundId"));
  const orderNumber = await orderNumberOf(uuid.parse(formData.get("itemId")));
  const note = String(formData.get("note") ?? "").trim();
  if (note.length < 5) back(orderNumber, "Tulis alasan penolakan (minimal 5 karakter).");
  try {
    await rejectRefundRequest(refundId, user.id, note);
    back(orderNumber, "refund-ditolak");
  } catch (error) {
    if (error instanceof RefundError) back(orderNumber, error.message);
    throw error;
  }
}

export type AdminRevealState =
  | { ok: true; accounts: string[]; files: Array<{ id: string; name: string }> }
  | { ok: false; error: string }
  | null;

/** SUPER_ADMIN membuka data pesanan untuk support: re-auth + alasan, tercatat (PRD 6.6). */
export async function adminRevealAction(
  _prev: AdminRevealState,
  formData: FormData,
): Promise<AdminRevealState> {
  const user = await requirePermissionOrThrow("delivery.reveal");
  const id = uuid.safeParse(formData.get("itemId"));
  if (!id.success) return { ok: false, error: "Tidak valid" };
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 10)
    return { ok: false, error: "Tulis alasan (minimal 10 karakter), mis. nomor tiket." };
  const r = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok) return { ok: false, error: "Password atau kode 2FA salah." };
  const h = await headers();
  try {
    const data = await revealDelivery({
      orderItemId: id.data,
      viewerId: user.id,
      mode: "support",
      reason,
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip"),
      userAgent: h.get("user-agent"),
    });
    return { ok: true, accounts: data.accounts, files: data.files.map((f) => ({ id: f.id, name: f.name })) };
  } catch (error) {
    if (error instanceof DeliveryAccessError) return { ok: false, error: error.message };
    log.error({ err: error }, "admin reveal gagal");
    return { ok: false, error: "Gagal membuka data." };
  }
}

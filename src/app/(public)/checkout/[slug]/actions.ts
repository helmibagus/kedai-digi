"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { hit, RATE_LIMITS } from "@/server/auth/rate-limit";
import { requireUser } from "@/server/auth/session";
import { getLogger } from "@/server/observability/logger";
import { placeWalletOrder } from "@/server/orders/checkout";
import { createDirectQrisOrder } from "@/server/orders/direct-qris";
import { processNewOrder } from "@/server/orders/fulfillment";

const log = getLogger({ module: "checkout-action" });

const schema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,200}$/),
  quantity: z.coerce.number().int().min(1).max(1000),
  unitPrice: z.string().regex(/^\d{1,12}$/),
  paidUnitPrice: z.string().regex(/^\d{1,12}$/),
  idempotencyKey: z.string().uuid(),
  method: z.enum(["saldo", "qris"]).default("saldo"),
  ack: z.literal("on"),
});

/**
 * Konfirmasi pembelian dengan saldo. Pesanan dibuat & saldo dipotong atomik, lalu dikirim
 * ke supplier dan ditunggu sebentar supaya produk otomatis langsung tampil selesai.
 */
export async function confirmCheckoutAction(formData: FormData) {
  const raw = {
    slug: formData.get("slug"),
    quantity: formData.get("quantity"),
    unitPrice: formData.get("unitPrice"),
    paidUnitPrice: formData.get("paidUnitPrice"),
    idempotencyKey: formData.get("idempotencyKey"),
    method: formData.get("method") ?? undefined,
    ack: formData.get("ack"),
  };
  const slug = typeof raw.slug === "string" ? raw.slug : "";
  const user = await requireUser(`/checkout/${slug}`);
  const parsed = schema.safeParse(raw);
  const back = (galat: string): never =>
    redirect(
      `/checkout/${encodeURIComponent(slug)}?jumlah=${encodeURIComponent(String(raw.quantity ?? "1"))}&galat=${galat}`,
    );
  if (!parsed.success) back(raw.ack === "on" ? "tidak-valid" : "setuju");
  const input = parsed.data!;
  if (!(await hit(`order:create:${user.id}`, RATE_LIMITS.ordersPerUser)).ok) back("terlalu-sering");

  if (input.method === "qris") {
    const qris = await createDirectQrisOrder({
      userId: user.id,
      customerName: user.name?.trim() || user.email,
      slug: input.slug,
      quantity: input.quantity,
      expectedUnitPrice: BigInt(input.unitPrice),
      expectedPaidUnitPrice: BigInt(input.paidUnitPrice),
      idempotencyKey: input.idempotencyKey,
    });
    if (!qris.ok) back(qris.code);
    redirect(`/dashboard/pesanan/${(qris as Extract<typeof qris, { ok: true }>).orderNumber}`);
  }

  const result = await placeWalletOrder({
    userId: user.id,
    slug: input.slug,
    quantity: input.quantity,
    expectedUnitPrice: BigInt(input.unitPrice),
    expectedPaidUnitPrice: BigInt(input.paidUnitPrice),
    idempotencyKey: input.idempotencyKey,
  });
  if (!result.ok) back(result.code);
  const ok = result as Extract<typeof result, { ok: true }>;

  if (ok.supplierOrderId) {
    try {
      await processNewOrder(ok.supplierOrderId, { waitMs: 6_000 });
    } catch (error) {
      // Pesanan & pembayaran sudah tercatat; cron/halaman pesanan melanjutkan prosesnya.
      log.error({ err: error, orderNumber: ok.orderNumber }, "proses pesanan setelah checkout gagal");
    }
  }
  redirect(`/dashboard/pesanan/${ok.orderNumber}`);
}

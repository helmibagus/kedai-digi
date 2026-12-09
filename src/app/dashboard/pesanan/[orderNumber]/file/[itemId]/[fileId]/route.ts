import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getLogger } from "@/lib/observability/logger";
import { revealDelivery } from "@/lib/orders/delivery";
import { getSupplierAdapterByCode } from "@/lib/supplier/registry";

export const maxDuration = 60;

const log = getLogger({ module: "delivery-file" });

/**
 * Unduh file hasil pesanan (ZIP) milik sendiri. File diambil dari supplier saat diminta
 * (tidak disimpan di server kita), dan setiap unduhan tercatat seperti "Lihat data".
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/dashboard/pesanan/[orderNumber]/file/[itemId]/[fileId]">,
) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Tidak diizinkan", { status: 401 });
  const { orderNumber, itemId, fileId } = await ctx.params;

  const item = await db.orderItem.findFirst({
    where: { id: itemId, order: { orderNumber, userId: user.id } },
    select: {
      supplierOrders: {
        where: { externalOrderId: { not: null } },
        take: 1,
        select: { externalOrderId: true, supplier: { select: { code: true } } },
      },
    },
  });
  const so = item?.supplierOrders[0];
  if (!so?.externalOrderId) return new Response("Tidak ditemukan", { status: 404 });

  try {
    // Memastikan file memang bagian dari pesanan ini + mencatat akses.
    const data = await revealDelivery({
      orderItemId: itemId,
      viewerId: user.id,
      mode: "owner",
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip"),
      userAgent: request.headers.get("user-agent"),
    });
    const file = data.files.find((f) => f.id === fileId);
    if (!file) return new Response("Tidak ditemukan", { status: 404 });
    const adapter = getSupplierAdapterByCode(so.supplier.code);
    if (!adapter?.downloadOrderFile) return new Response("Tidak tersedia", { status: 503 });
    const upstream = await adapter.downloadOrderFile(so.externalOrderId, fileId);
    const name = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "pesanan.zip";
    return new Response(upstream.body, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${name.endsWith(".zip") ? name : `${name}.zip`}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    log.warn({ err: error, itemId }, "unduh file pesanan gagal");
    return new Response("File tidak bisa diunduh sekarang. Coba lagi atau hubungi CS.", { status: 502 });
  }
}

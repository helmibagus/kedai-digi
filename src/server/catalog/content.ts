import "server-only";
import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";

/** Simpan judul/highlight/deskripsi hasil edit admin; menandai konten sebagai MANUAL. */
export async function saveManualProductContent(input: {
  productId: string;
  actorId: string;
  name: string;
  highlights: string[];
  descriptionHtml: string | null;
}) {
  await db.$transaction(async (tx) => {
    const before = await tx.product.findUnique({
      where: { id: input.productId },
      select: { name: true, highlights: true, contentSource: true },
    });
    if (!before) return;
    await tx.product.update({
      where: { id: input.productId },
      data: {
        name: input.name,
        highlights: input.highlights,
        description: input.descriptionHtml,
        contentSource: "MANUAL",
        localizedAt: new Date(),
      },
    });
    await writeAuditLog({
      tx,
      actorId: input.actorId,
      action: "catalog.product.content_edit",
      entityType: "Product",
      entityId: input.productId,
      before,
      after: { name: input.name, highlights: input.highlights, contentSource: "MANUAL" },
    });
  });
}

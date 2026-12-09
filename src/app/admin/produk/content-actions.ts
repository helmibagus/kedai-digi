"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermissionOrThrow } from "@/server/auth/session";
import { saveManualProductContent } from "@/server/catalog/content";
import { cleanText } from "@/server/catalog/present";
import { stripContacts, textToHtml } from "@/server/catalog/rich-text";
import { revalidateCatalog } from "@/server/catalog/revalidate";

const uuid = z.string().uuid();

const contentSchema = z.object({
  id: uuid,
  title: z.string().trim().min(3).max(90),
  highlights: z
    .string()
    .max(2_000)
    .transform((v) =>
      v
        .split("\n")
        .map((l) => cleanText(stripContacts(l.replace(/^[-*•]\s*/, ""))).slice(0, 80))
        .filter((l) => l.length >= 2)
        .slice(0, 6),
    ),
  description: z.string().max(6_000),
});

/** Simpan suntingan admin. Konten MANUAL tidak pernah ditimpa sinkronisasi supplier. */
export async function updateProductContentAction(formData: FormData) {
  const user = await requirePermissionOrThrow("catalog.manage");
  const parsed = contentSchema.safeParse({
    id: formData.get("id"),
    title: formData.get("title"),
    highlights: formData.get("highlights") ?? "",
    description: formData.get("description") ?? "",
  });
  const id = uuid.safeParse(formData.get("id"));
  if (!parsed.success) redirect(id.success ? `/admin/produk/${id.data}?pesan=tidak-valid` : "/admin/produk");

  const { title, highlights, description } = parsed.data;
  const cleanTitle = cleanText(stripContacts(title)).slice(0, 90);
  await saveManualProductContent({
    productId: parsed.data.id,
    actorId: user.id,
    name: cleanTitle,
    highlights,
    descriptionHtml: textToHtml(description) || null,
  });
  revalidateCatalog({ immediate: true });
  redirect(`/admin/produk/${parsed.data.id}?pesan=disimpan`);
}

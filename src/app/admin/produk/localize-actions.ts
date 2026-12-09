"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermissionOrThrow } from "@/server/auth/session";
import {
  LocalizeBusyError,
  localizeBatch,
  relocalizeProduct,
  saveManualProductContent,
} from "@/server/catalog/localize";
import { textToHtml } from "@/server/catalog/localize-core";
import { cleanText } from "@/server/catalog/present";
import { stripContacts } from "@/server/catalog/rich-text";
import { revalidateCatalog } from "@/server/catalog/revalidate";
import { getLogger } from "@/server/observability/logger";

const log = getLogger({ module: "admin-localize" });

export type LocalizeBatchResult =
  | { ok: true; done: number; failed: number; remaining: number; stoppedReason: string | null }
  | { ok: false; busy: boolean; message: string };

/** Satu putaran terjemahan massal (±45 detik). Dipanggil berulang oleh tombol di admin. */
export async function localizeBatchAction(): Promise<LocalizeBatchResult> {
  const user = await requirePermissionOrThrow("catalog.manage");
  try {
    const r = await localizeBatch({ actorId: user.id, timeBudgetMs: 45_000 });
    if (r.done) revalidateCatalog({ immediate: false });
    return {
      ok: true,
      done: r.done,
      failed: r.failed,
      remaining: r.remaining,
      stoppedReason: r.stoppedReason,
    };
  } catch (error) {
    if (error instanceof LocalizeBusyError) {
      return {
        ok: false,
        busy: true,
        message: "Terjemahan sedang berjalan di tempat lain. Coba lagi sebentar.",
      };
    }
    log.error({ err: error }, "terjemahan massal gagal");
    return { ok: false, busy: false, message: "Terjemahan gagal dijalankan. Detail tercatat di log." };
  }
}

const uuid = z.string().uuid();

export async function relocalizeProductAction(formData: FormData) {
  const user = await requirePermissionOrThrow("catalog.manage");
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) redirect("/admin/produk");
  let ok = false;
  try {
    ok = await relocalizeProduct(id.data, user.id);
  } catch (error) {
    log.warn({ err: error, productId: id.data }, "terjemahan ulang gagal");
  }
  if (ok) revalidateCatalog({ immediate: true });
  redirect(`/admin/produk/${id.data}?pesan=${ok ? "ai-ok" : "ai-gagal"}`);
}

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

/** Simpan suntingan admin. Konten MANUAL tidak pernah ditimpa sinkron maupun AI otomatis. */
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

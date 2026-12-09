import { connection } from "next/server";
import { LocalizeBusyError, localizeBatch } from "@/server/catalog/localize";
import { revalidateCatalog } from "@/server/catalog/revalidate";
import { safeEqual } from "@/server/crypto/hash";
import { env } from "@/server/env";
import { getLogger } from "@/server/observability/logger";

export const maxDuration = 60;

const log = getLogger({ module: "cron-localize-products" });
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/cron/localize-products — terjemahkan produk baru/berubah ke Bahasa Indonesia
 * setelah sinkronisasi harian. Sisa yang belum selesai dilanjutkan esoknya atau lewat admin.
 */
export async function GET(request: Request) {
  await connection();
  const secret = env().CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return json({ error: { code: "UNAUTHORIZED", message: "Tidak diizinkan" } }, 401);
  }
  try {
    const summary = await localizeBatch({ timeBudgetMs: 50_000 });
    if (summary.done) revalidateCatalog({ immediate: false });
    return json({ data: summary });
  } catch (error) {
    if (error instanceof LocalizeBusyError) return json({ data: { skipped: error.message } });
    log.error({ err: error }, "terjemahan terjadwal gagal");
    return json({ error: { code: "LOCALIZE_FAILED", message: "Terjemahan gagal" } }, 502);
  }
}

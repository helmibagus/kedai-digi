import { connection } from "next/server";
import { revalidateCatalog } from "@/lib/catalog/revalidate";
import { refreshUsdRate } from "@/lib/catalog/fx";
import { latestFxRate } from "@/lib/catalog/settings";
import { SyncInProgressError, syncCatalog } from "@/lib/catalog/sync";
import { safeEqual } from "@/lib/crypto/hash";
import { env } from "@/lib/env";
import { getLogger } from "@/lib/observability/logger";
import { getSupplierAdapter } from "@/lib/supplier/registry";
import { reconcileWallets } from "@/lib/wallet/reconcile";

export const maxDuration = 60;

const log = getLogger({ module: "cron-sync-products" });
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * GET /api/cron/sync-products — dipanggil Vercel Cron dengan `Authorization: Bearer
 * $CRON_SECRET`. Satu panggilan memproses katalog sampai batas waktu; sisanya dilanjutkan
 * panggilan berikutnya dari cursor yang tersimpan.
 */
export async function GET(request: Request) {
  await connection();
  const secret = env().CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
    return json({ error: { code: "UNAUTHORIZED", message: "Tidak diizinkan" } }, 401);
  }

  const requestId = request.headers.get("x-vercel-id") ?? undefined;
  // Rekonsiliasi ledger harian (cepat), dijalankan sebelum pekerjaan katalog.
  const reconcile = await reconcileWallets()
    .then((r) => ({ wallets: r.wallets, mismatches: r.mismatches.length }))
    .catch((error: unknown) => {
      log.error({ err: error }, "rekonsiliasi wallet gagal");
      return { error: "rekonsiliasi gagal" };
    });
  // Perbarui kurs dulu (bila mode otomatis), agar harga dihitung dengan kurs hari ini.
  const fx = await refreshUsdRate();
  const adapter = getSupplierAdapter({ requestId });
  if (!adapter) return json({ data: { skipped: "supplier belum dikonfigurasi" } });
  if (adapter.currency !== "IDR" && !(await latestFxRate(adapter.currency))) {
    log.warn({ currency: adapter.currency }, "kurs belum diisi, sinkronisasi dilewati");
    return json({ data: { skipped: `kurs ${adapter.currency}→IDR belum diisi` } });
  }

  try {
    const summary = await syncCatalog(adapter, { timeBudgetMs: 50_000, requestId });
    revalidateCatalog({ immediate: false });
    return json({ data: { ...summary, fx: fx.message, reconcile } });
  } catch (error) {
    if (error instanceof SyncInProgressError) return json({ data: { skipped: error.message } });
    log.error({ err: error }, "sinkronisasi terjadwal gagal");
    return json({ error: { code: "SYNC_FAILED", message: "Sinkronisasi gagal" } }, 502);
  }
}

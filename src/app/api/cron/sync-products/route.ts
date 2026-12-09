import { connection } from "next/server";
import { revalidateCatalog } from "@/server/catalog/revalidate";
import { refreshUsdRate } from "@/server/catalog/fx";
import { latestFxRate } from "@/server/catalog/settings";
import { SyncInProgressError, syncCatalog } from "@/server/catalog/sync";
import { safeEqual } from "@/server/crypto/hash";
import { env } from "@/server/env";
import { runJob } from "@/server/jobs";
import { checkAlertConditions, sendAdminAlert } from "@/server/ops/alerts";
import { getLogger } from "@/server/observability/logger";
import { syncOpenOrders } from "@/server/orders/fulfillment";
import { purgeExpiredDeliveries } from "@/server/orders/retention";
import { expireStaleDeposits } from "@/server/payment/deposits";
import { getSupplierAdapter } from "@/server/supplier/registry";
import { reconcileWallets } from "@/server/wallet/reconcile";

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
    .then(async (r) => {
      if (r.mismatches.length) {
        await sendAdminAlert({
          kind: "reconcile_mismatch",
          title: `Rekonsiliasi wallet: ${r.mismatches.length} selisih`,
          lines: [
            "Saldo wallet tidak sama dengan jumlah ledger. Wallet terkait perlu diperiksa sebelum transaksi berikutnya.",
          ],
          dedupeKey: "reconcile-mismatch",
          ctaPath: "/admin/wallet",
        });
      }
      return { wallets: r.wallets, mismatches: r.mismatches.length };
    })
    .catch((error: unknown) => {
      log.error({ err: error }, "rekonsiliasi wallet gagal");
      return { error: "rekonsiliasi gagal" };
    });
  // Pembayaran yang lewat batas waktu → EXPIRED. Halaman deposit juga melakukannya per
  // pelanggan saat dibuka; cron ini membersihkan sisanya (paket Hobby: cron harian).
  const payments = await runJob(
    "payments-expire",
    async () => {
      const r = await expireStaleDeposits();
      return { ...r, itemCount: r.expired + r.failed };
    },
    { requestId },
  );
  // Jaring pengaman pesanan: kirim yang tertunda, tandai yang macet, cek status supplier.
  const orders = await runJob("orders-sync", () => syncOpenOrders({ timeBudgetMs: 15_000 }), { requestId });
  // Hapus data akun pesanan yang melewati masa simpan (Kebijakan Privasi).
  const retention = await runJob("delivery-purge", () => purgeExpiredDeliveries(), { requestId });
  const alerts = await runJob("alerts", async () => ({ ...(await checkAlertConditions()), itemCount: 0 }), {
    requestId,
  });
  // Perbarui kurs dulu (bila mode otomatis), agar harga dihitung dengan kurs hari ini.
  const fx = await refreshUsdRate();
  const adapter = getSupplierAdapter({ requestId });
  if (!adapter)
    return json({ data: { skipped: "supplier belum dikonfigurasi", payments, orders, retention, alerts } });
  if (adapter.currency !== "IDR" && !(await latestFxRate(adapter.currency))) {
    log.warn({ currency: adapter.currency }, "kurs belum diisi, sinkronisasi dilewati");
    return json({ data: { skipped: `kurs ${adapter.currency}→IDR belum diisi` } });
  }

  try {
    const summary = await syncCatalog(adapter, { timeBudgetMs: 35_000, requestId });
    revalidateCatalog({ immediate: false });
    return json({ data: { ...summary, fx: fx.message, reconcile, payments, orders, retention, alerts } });
  } catch (error) {
    if (error instanceof SyncInProgressError) return json({ data: { skipped: error.message } });
    log.error({ err: error }, "sinkronisasi terjadwal gagal");
    return json({ error: { code: "SYNC_FAILED", message: "Sinkronisasi gagal" } }, 502);
  }
}

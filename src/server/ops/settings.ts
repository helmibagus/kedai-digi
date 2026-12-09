import "server-only";
import { z } from "zod";
import { db } from "@/server/db";

/**
 * Pengaturan operasional (PRD 13): maintenance mode & ambang alert. Disimpan di
 * SiteSetting agar bisa diubah SUPER_ADMIN tanpa deploy.
 */

export const MAINTENANCE_KEY = "maintenance";
export const ALERTS_KEY = "alerts";

const maintenanceSchema = z.object({
  enabled: z.boolean(),
  message: z.string().max(300).nullish(),
});
export type Maintenance = { enabled: boolean; message: string | null };

export const DEFAULT_MAINTENANCE_MESSAGE =
  "Kedai Digi sedang dalam pemeliharaan. Deposit dan pembelian dibuka kembali sebentar lagi; katalog tetap bisa dilihat.";

/** Status maintenance. Gagal membaca → dianggap tidak maintenance (jangan kunci toko karena error). */
export async function getMaintenance(): Promise<Maintenance> {
  const row = await db.siteSetting.findUnique({ where: { key: MAINTENANCE_KEY } }).catch(() => null);
  const parsed = maintenanceSchema.safeParse(row?.value);
  if (!parsed.success || !parsed.data.enabled) return { enabled: false, message: null };
  return { enabled: true, message: parsed.data.message?.trim() || DEFAULT_MAINTENANCE_MESSAGE };
}

const alertsSchema = z.object({
  /** Ambang saldo supplier, dalam mata uang saldo supplier (HStockPlus: USD). */
  supplierBalanceMin: z.number().nonnegative(),
});
export type AlertSettings = z.infer<typeof alertsSchema>;
export const DEFAULT_ALERT_SETTINGS: AlertSettings = { supplierBalanceMin: 10 };

export async function getAlertSettings(): Promise<AlertSettings> {
  const row = await db.siteSetting.findUnique({ where: { key: ALERTS_KEY } }).catch(() => null);
  const parsed = alertsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_ALERT_SETTINGS;
}

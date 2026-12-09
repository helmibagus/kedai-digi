import "server-only";
import { hit } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { sendEmail } from "@/server/email/send";
import { env } from "@/server/env";
import { getLogger } from "@/server/observability/logger";
import { getSupplierAdapter } from "@/server/supplier/registry";
import { getAlertSettings } from "./settings";

const log = getLogger({ module: "alerts" });

/**
 * Alert admin (PRD 13 "Monitoring & Alert"): email ke SUPER_ADMIN (+ FINANCE untuk urusan
 * uang) dan Telegram bila dikonfigurasi. Setiap alert punya dedupeKey supaya kondisi yang
 * sama tidak membanjiri kotak masuk (default sekali per 6 jam).
 */
export type AlertKind =
  | "supplier_balance_low"
  | "supplier_rejected"
  | "order_unknown"
  | "job_failed"
  | "reconcile_mismatch"
  | "webhook_verification"
  | "ticket_urgent";

const MONEY_KINDS: AlertKind[] = [
  "supplier_balance_low",
  "supplier_rejected",
  "reconcile_mismatch",
  "order_unknown",
];

export async function sendAdminAlert(input: {
  kind: AlertKind;
  title: string;
  lines: string[];
  dedupeKey: string;
  ctaPath?: string;
  dedupeHours?: number;
}): Promise<"sent" | "deduped" | "failed"> {
  try {
    const gate = await hit(`alert:${input.dedupeKey}`, {
      limit: 1,
      windowSec: Math.round((input.dedupeHours ?? 6) * 3600),
    });
    if (!gate.ok) return "deduped";

    const roles = MONEY_KINDS.includes(input.kind)
      ? (["SUPER_ADMIN", "FINANCE"] as const)
      : (["SUPER_ADMIN"] as const);
    const admins = await db.user.findMany({
      where: { role: { in: [...roles] }, status: "ACTIVE" },
      select: { email: true },
      take: 20,
    });
    await Promise.all(
      admins.map((a) =>
        sendEmail({
          to: a.email,
          template: "notification",
          props: {
            title: `[Alert] ${input.title}`,
            lines: input.lines,
            ctaLabel: "Buka admin",
            ctaPath: input.ctaPath ?? "/admin",
          },
        }),
      ),
    );
    await sendTelegram(
      `⚠️ ${input.title}\n${input.lines.join("\n")}\n${env().APP_URL}${input.ctaPath ?? "/admin"}`,
    );
    log.warn({ kind: input.kind, dedupeKey: input.dedupeKey }, "alert admin dikirim");
    return "sent";
  } catch (error) {
    log.error({ err: error, kind: input.kind }, "gagal mengirim alert admin");
    return "failed";
  }
}

async function sendTelegram(text: string) {
  const { TELEGRAM_BOT_TOKEN, TELEGRAM_ALERT_CHAT_ID } = env();
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_ALERT_CHAT_ID) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: TELEGRAM_ALERT_CHAT_ID,
        text: text.slice(0, 3500),
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) log.warn({ status: res.status }, "telegram menolak alert");
  } catch (error) {
    log.warn({ err: error }, "telegram tidak bisa dihubungi");
  }
}

/** Jumlah job yang dua run terakhirnya gagal. */
async function failingJobs(): Promise<string[]> {
  const recent = await db.jobRun.findMany({
    where: { startedAt: { gte: new Date(Date.now() - 7 * 86400_000) } },
    orderBy: { startedAt: "desc" },
    select: { job: true, status: true },
    take: 300,
  });
  const byJob = new Map<string, string[]>();
  for (const r of recent) {
    const list = byJob.get(r.job) ?? [];
    if (list.length < 2) list.push(r.status);
    byJob.set(r.job, list);
  }
  return [...byJob].filter(([, s]) => s.length === 2 && s.every((x) => x === "FAILED")).map(([j]) => j);
}

/**
 * Periksa kondisi alert berkala (cron harian & saat dashboard admin dibuka):
 * saldo supplier rendah, pesanan UNKNOWN > 30 menit, job gagal 2× berturut-turut.
 * Rekonsiliasi wallet & verifikasi webhook memicu alertnya sendiri saat terjadi.
 */
export async function checkAlertConditions() {
  const result: Record<string, unknown> = {};
  const settings = await getAlertSettings();

  const adapter = getSupplierAdapter();
  if (adapter) {
    try {
      const bal = await adapter.getBalance();
      const amount = Number(bal.amount);
      result.supplierBalance = bal;
      if (Number.isFinite(amount) && amount < settings.supplierBalanceMin) {
        result.supplierAlert = await sendAdminAlert({
          kind: "supplier_balance_low",
          title: `Saldo ${adapter.name} rendah: ${bal.amount} ${bal.currency}`,
          lines: [
            `Saldo di bawah ambang ${settings.supplierBalanceMin} ${bal.currency}.`,
            "Pesanan baru akan ditolak supplier (lalu direfund otomatis) sampai saldo diisi.",
          ],
          dedupeKey: "supplier-balance-low",
          ctaPath: "/admin/produk",
        });
      }
    } catch (error) {
      result.supplierBalance = "error";
      log.warn({ err: error }, "cek saldo supplier gagal");
    }
  }

  const stuck = await db.order.count({
    where: { status: "UNKNOWN", updatedAt: { lt: new Date(Date.now() - 30 * 60_000) } },
  });
  result.unknownOrders = stuck;
  if (stuck > 0) {
    result.unknownAlert = await sendAdminAlert({
      kind: "order_unknown",
      title: `${stuck} pesanan berstatus tidak pasti > 30 menit`,
      lines: ["Cek dashboard HStockPlus, lalu hubungkan nomor pesanan atau refund di Admin → Pesanan."],
      dedupeKey: "order-unknown-30m",
      ctaPath: "/admin/pesanan?filter=UNKNOWN",
    });
  }

  const jobs = await failingJobs();
  result.failingJobs = jobs;
  for (const job of jobs) {
    await sendAdminAlert({
      kind: "job_failed",
      title: `Job ${job} gagal 2× berturut-turut`,
      lines: ["Lihat detail error di Admin → Log → Job."],
      dedupeKey: `job-failed:${job}`,
      ctaPath: "/admin/log?tab=job",
    });
  }
  return result;
}

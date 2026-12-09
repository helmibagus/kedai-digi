import "server-only";
import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";
import { getLogger } from "@/server/observability/logger";
import { changeBps, fetchUsdIdr } from "./fx-core";
import { latestFxRate } from "./settings";

/**
 * Kurs USD→IDR otomatis dari Frankfurter (https://frankfurter.dev, tanpa API key,
 * boleh dipakai komersial). Sumber utama: data Bank Indonesia (`providers=BI`); bila
 * tidak tersedia, kurs gabungan Frankfurter.
 *
 * Pengaman:
 * - kurs harus wajar (5.000–50.000) dan tanggalnya tidak lebih dari 7 hari;
 * - perubahan > 5% dari kurs aktif TIDAK diterapkan otomatis (bisa data salah) — admin
 *   diberi tahu lewat status dan bisa mengisi manual;
 * - admin bisa mematikan mode otomatis; kurs manual tidak akan ditimpa.
 */

const log = getLogger({ module: "fx" });
const MAX_JUMP_BPS = 500n; // 5%
export const FX_AUTO_KEY = "fx:usd:auto";
export const FX_STATUS_KEY = "fx:usd:status";

export type FxStatus = {
  checkedAt: string;
  ok: boolean;
  message: string;
  rate?: string;
  date?: string;
  source?: string;
};

export async function isFxAuto(): Promise<boolean> {
  const row = await db.siteSetting.findUnique({ where: { key: FX_AUTO_KEY } });
  return (row?.value as { enabled?: boolean } | null)?.enabled ?? true;
}

export async function setFxAuto(enabled: boolean, actorId: string | null) {
  await db.siteSetting.upsert({
    where: { key: FX_AUTO_KEY },
    create: { key: FX_AUTO_KEY, value: { enabled }, updatedById: actorId },
    update: { value: { enabled }, updatedById: actorId },
  });
}

export async function getFxStatus(): Promise<FxStatus | null> {
  const row = await db.siteSetting.findUnique({ where: { key: FX_STATUS_KEY } });
  return (row?.value as FxStatus | null) ?? null;
}

async function saveStatus(status: FxStatus) {
  await db.siteSetting.upsert({
    where: { key: FX_STATUS_KEY },
    create: { key: FX_STATUS_KEY, value: status },
    update: { value: status },
  });
}

/**
 * Perbarui kurs USD bila mode otomatis aktif. Tidak pernah melempar error: kegagalan
 * dicatat di status dan kurs lama tetap dipakai.
 */
export async function refreshUsdRate(
  opts: { actorId?: string | null; force?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<FxStatus> {
  const checkedAt = new Date().toISOString();
  if (!opts.force && !(await isFxAuto())) {
    return { checkedAt, ok: true, message: "mode manual, kurs tidak diubah" };
  }
  let status: FxStatus;
  try {
    const fetched = await fetchUsdIdr(opts.fetchImpl);
    const previous = await latestFxRate("USD");
    const jump = previous ? changeBps(previous, fetched.rate) : 0n;
    if (previous && jump > MAX_JUMP_BPS && !opts.force) {
      status = {
        checkedAt,
        ok: false,
        ...fetched,
        message: `kurs baru Rp${fetched.rate} berbeda ${Number(jump) / 100}% dari kurs aktif Rp${previous}; tidak diterapkan otomatis`,
      };
    } else if (previous && Number(previous) === Number(fetched.rate)) {
      status = { checkedAt, ok: true, ...fetched, message: "kurs tidak berubah" };
    } else {
      await db.$transaction(async (tx) => {
        const row = await tx.exchangeRate.create({
          data: {
            baseCurrency: "USD",
            quoteCurrency: "IDR",
            rate: fetched.rate,
            source: fetched.source,
            effectiveAt: new Date(),
          },
        });
        await writeAuditLog({
          tx,
          actorId: opts.actorId ?? null,
          action: "pricing.fx.auto_update",
          entityType: "ExchangeRate",
          entityId: row.id,
          before: { USD_IDR: previous },
          after: { USD_IDR: fetched.rate, date: fetched.date, source: fetched.source },
        });
      });
      status = { checkedAt, ok: true, ...fetched, message: "kurs diperbarui" };
    }
  } catch (error) {
    status = {
      checkedAt,
      ok: false,
      message: `gagal mengambil kurs: ${(error as Error).message}`.slice(0, 300),
    };
  }
  if (!status.ok) log.warn(status, "pembaruan kurs otomatis tidak diterapkan");
  await saveStatus(status);
  return status;
}

/** Kurs manual dari admin: disimpan sebagai riwayat dan mematikan mode otomatis. */
export async function setManualUsdRate(rate: string, actorId: string) {
  const previous = await latestFxRate("USD");
  await db.$transaction(async (tx) => {
    const row = await tx.exchangeRate.create({
      data: { baseCurrency: "USD", quoteCurrency: "IDR", rate, source: "admin", effectiveAt: new Date() },
    });
    await writeAuditLog({
      tx,
      actorId,
      action: "pricing.fx.update",
      entityType: "ExchangeRate",
      entityId: row.id,
      before: { USD_IDR: previous },
      after: { USD_IDR: rate },
    });
  });
  // Kurs manual tidak boleh ditimpa pembaruan otomatis berikutnya.
  await setFxAuto(false, actorId);
}

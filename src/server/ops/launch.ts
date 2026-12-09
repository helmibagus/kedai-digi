import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { hmac, safeEqual } from "@/server/crypto";
import { db } from "@/server/db";
import { env } from "@/server/env";
import {
  normalizeInviteCode,
  parseLaunchSettings,
  registrationGate,
  type LaunchMode,
  type LaunchSettings,
  type RegistrationGate,
} from "./launch-rules";

/** Pengaturan soft launch di SiteSetting (PRD §25 Phase 9). */
export const LAUNCH_KEY = "launch";
/** Tag cache mode pendaftaran; diperbarui saat admin menyimpan. */
export const LAUNCH_TAG = "launch";

/** Baca langsung dari DB (admin & server action). Gagal baca → bawaan (publik). */
export async function getLaunchSettings(): Promise<LaunchSettings> {
  try {
    const row = await db.siteSetting.findUnique({ where: { key: LAUNCH_KEY } });
    return parseLaunchSettings(row?.value);
  } catch {
    return parseLaunchSettings(null);
  }
}

/** Mode pendaftaran untuk halaman publik (di-cache, tanpa hash kode). */
export async function getRegistrationMode(): Promise<LaunchMode> {
  "use cache";
  cacheTag(LAUNCH_TAG);
  cacheLife("minutes");
  return (await getLaunchSettings()).mode;
}

export function hashInviteCode(code: string): string {
  return hmac(`invite:${normalizeInviteCode(code)}`, env().HASH_PEPPER);
}

export function countCustomers(): Promise<number> {
  return db.user.count({ where: { role: "CUSTOMER" } });
}

/** Pemeriksaan pendaftaran akun baru. Dipanggil sebelum user dibuat. */
export async function checkRegistration(rawCode: unknown): Promise<RegistrationGate> {
  const settings = await getLaunchSettings();
  if (settings.mode === "public") return { ok: true };
  const code = normalizeInviteCode(rawCode);
  const codeMatches =
    Boolean(code) &&
    Boolean(settings.inviteCodeHash) &&
    safeEqual(hashInviteCode(code), settings.inviteCodeHash!);
  return registrationGate(settings, {
    codeProvided: Boolean(code),
    codeMatches,
    customerCount: codeMatches ? await countCustomers() : 0,
  });
}

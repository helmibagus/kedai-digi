import "server-only";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { hmac } from "@/server/crypto";
import { getLogger } from "@/server/observability/logger";

const log = getLogger({ module: "turnstile" });

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Field yang ditambahkan widget Turnstile ke form. */
export const TURNSTILE_FIELD = "cf-turnstile-response";

export type TurnstileAction = "login" | "register" | "forgot";

/** Aktif bila site key (publik) dan secret key sama-sama terpasang. */
export function isTurnstileEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && env().TURNSTILE_SECRET_KEY);
}

/**
 * Verifikasi token di server Cloudflare. Gagal tertutup: token kosong, salah action,
 * atau Cloudflare tidak bisa dihubungi dianggap tidak lolos.
 */
export async function verifyTurnstile(
  token: FormDataEntryValue | null,
  ip: string | null,
  action: TurnstileAction,
): Promise<boolean> {
  if (!isTurnstileEnabled()) return true;
  if (typeof token !== "string" || token.length < 10 || token.length > 4096) return false;
  const body = new URLSearchParams({ secret: env().TURNSTILE_SECRET_KEY!, response: token });
  if (ip && ip !== "unknown") body.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(5_000) });
    const data = (await res.json()) as { success?: boolean; action?: string; "error-codes"?: string[] };
    if (!data.success) {
      log.info({ action, errors: data["error-codes"] }, "turnstile ditolak");
      return false;
    }
    if (data.action && data.action !== action) {
      log.warn({ expected: action, got: data.action }, "turnstile action tidak cocok");
      return false;
    }
    return true;
  } catch (error) {
    log.error({ err: error, action }, "turnstile tidak bisa diverifikasi");
    return false;
  }
}

/** Ambang login: setelah 2 kali gagal (per akun atau per IP) dalam 15 menit, wajib Turnstile. */
const LOGIN_FAILURES_BEFORE_CHALLENGE = 2;
const LOGIN_WINDOW_MS = 15 * 60_000;

export async function loginNeedsChallenge(email: string, ip: string | null): Promise<boolean> {
  if (!isTurnstileEnabled()) return false;
  const identifier = hmac(`login:${email}`, env().HASH_PEPPER);
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const failures = await db.loginAttempt.count({
    where: {
      success: false,
      createdAt: { gte: since },
      OR: [{ identifier }, ...(ip && ip !== "unknown" ? [{ ip }] : [])],
    },
  });
  return failures >= LOGIN_FAILURES_BEFORE_CHALLENGE;
}

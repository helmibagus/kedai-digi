import { Secret, TOTP } from "otpauth";
import { randomInt } from "node:crypto";

/**
 * Logika TOTP murni (RFC 6238: SHA1, 6 digit, periode 30 detik) — kompatibel dengan
 * Google Authenticator, Authy, 1Password, dsb.
 */
export const TOTP_ISSUER = "Kedai Digi";

export function generateTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

function totpFor(secretBase32: string, label = "akun") {
  return new TOTP({
    issuer: TOTP_ISSUER,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secretBase32),
  });
}

export function totpUri(secretBase32: string, accountLabel: string): string {
  return totpFor(secretBase32, accountLabel).toString();
}

/**
 * Validasi kode dengan toleransi ±1 periode (jam perangkat sedikit meleset).
 * Mengembalikan counter (time step) yang cocok, atau null. Caller wajib menolak
 * counter yang sudah pernah dipakai (anti-replay).
 */
export function verifyTotp(secretBase32: string, code: string, timestamp = Date.now()): number | null {
  const normalized = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return null;
  const delta = totpFor(secretBase32).validate({ token: normalized, timestamp, window: 1 });
  if (delta === null) return null;
  return Math.floor(timestamp / 1000 / 30) + delta;
}

export function generateTotpCode(secretBase32: string, timestamp = Date.now()): string {
  return totpFor(secretBase32).generate({ timestamp });
}

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // tanpa 0/O, 1/I

/** 10 kode pemulihan sekali pakai, format "XXXXX-XXXXX". */
export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    let s = "";
    for (let i = 0; i < 10; i++) s += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

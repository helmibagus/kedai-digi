import "server-only";
import { db } from "@/server/db";
import { decryptSecret, encryptSecret, hmac } from "@/server/crypto";
import { env } from "@/server/env";
import { claimOnce } from "./rate-limit";
import {
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  totpUri,
  verifyTotp,
} from "./totp-core";

const secretContext = (userId: string) => `totp:${userId}`;
const hashRecovery = (code: string) => hmac(`recovery:${normalizeRecoveryCode(code)}`, env().HASH_PEPPER);

/**
 * Mulai pendaftaran 2FA: buat secret baru (terenkripsi), belum aktif sampai dikonfirmasi.
 */
export async function beginTwoFactorEnrollment(userId: string, email: string) {
  const secret = generateTotpSecret();
  const { envelope } = encryptSecret(secret, secretContext(userId));
  await db.user.update({
    where: { id: userId },
    data: { twoFactorSecret: envelope, twoFactorEnabled: false, twoFactorEnabledAt: null },
  });
  return { secret, uri: totpUri(secret, email) };
}

/** Konfirmasi kode pertama → 2FA aktif, kembalikan kode pemulihan (ditampilkan sekali). */
export async function confirmTwoFactorEnrollment(userId: string, code: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.twoFactorSecret) return { ok: false as const };
  const secret = decryptSecret(user.twoFactorSecret, secretContext(userId));
  const counter = verifyTotp(secret, code);
  if (counter === null || !(await claimOnce(`totp:${userId}:${counter}`, 120))) {
    return { ok: false as const };
  }
  const recoveryCodes = generateRecoveryCodes();
  await db.$transaction([
    db.twoFactorRecoveryCode.deleteMany({ where: { userId } }),
    db.twoFactorRecoveryCode.createMany({
      data: recoveryCodes.map((c) => ({ userId, codeHash: hashRecovery(c) })),
    }),
    db.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true, twoFactorEnabledAt: new Date() },
    }),
  ]);
  return { ok: true as const, recoveryCodes };
}

/**
 * Verifikasi kode 2FA saat login atau re-authentication.
 * Menerima kode TOTP 6 digit atau kode pemulihan (sekali pakai).
 */
export async function verifyTwoFactor(userId: string, code: string): Promise<boolean> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true },
  });
  if (!user?.twoFactorEnabled || !user.twoFactorSecret) return false;

  const trimmed = code.trim();
  if (/^\d{6}$/.test(trimmed.replace(/\s/g, ""))) {
    const secret = decryptSecret(user.twoFactorSecret, secretContext(userId));
    const counter = verifyTotp(secret, trimmed);
    // Anti-replay: satu kode hanya sah sekali.
    return counter !== null && (await claimOnce(`totp:${userId}:${counter}`, 120));
  }

  // Kode pemulihan: tandai terpakai secara atomic.
  const used = await db.twoFactorRecoveryCode.updateMany({
    where: { userId, codeHash: hashRecovery(trimmed), usedAt: null },
    data: { usedAt: new Date() },
  });
  return used.count === 1;
}

export async function disableTwoFactor(userId: string) {
  await db.$transaction([
    db.twoFactorRecoveryCode.deleteMany({ where: { userId } }),
    db.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorEnabledAt: null },
    }),
  ]);
}

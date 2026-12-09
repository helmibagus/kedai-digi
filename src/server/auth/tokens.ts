import "server-only";
import type { AuthTokenType } from "@/generated/prisma/enums";
import { db } from "@/server/db";
import { hmac, randomToken } from "@/server/crypto";
import { env } from "@/server/env";

/**
 * Token sekali pakai untuk verifikasi email, reset password, dan ganti email.
 * Hanya HMAC token yang disimpan; token asli hanya ada di link email.
 */
const TTL_MINUTES: Record<AuthTokenType, number> = {
  EMAIL_VERIFICATION: 24 * 60,
  PASSWORD_RESET: 60,
  EMAIL_CHANGE: 24 * 60,
};

const hashToken = (token: string) => hmac(`auth-token:${token}`, env().HASH_PEPPER);

export async function issueAuthToken(params: {
  userId: string;
  type: AuthTokenType;
  newEmail?: string;
}): Promise<string> {
  const token = randomToken(32);
  await db.$transaction([
    // Token lama dengan tipe sama dibatalkan agar hanya link terbaru yang berlaku.
    db.authToken.updateMany({
      where: { userId: params.userId, type: params.type, usedAt: null },
      data: { usedAt: new Date() },
    }),
    db.authToken.create({
      data: {
        userId: params.userId,
        type: params.type,
        tokenHash: hashToken(token),
        newEmail: params.newEmail,
        expiresAt: new Date(Date.now() + TTL_MINUTES[params.type] * 60_000),
      },
    }),
  ]);
  return token;
}

/**
 * Pakai token: valid hanya jika tipe cocok, belum dipakai, dan belum kedaluwarsa.
 * Penandaan `usedAt` atomic sehingga token tidak bisa dipakai dua kali secara paralel.
 */
export async function consumeAuthToken(token: string, type: AuthTokenType) {
  if (!token || token.length > 128) return null;
  const tokenHash = hashToken(token);
  const now = new Date();
  const claimed = await db.authToken.updateMany({
    where: { tokenHash, type, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (claimed.count !== 1) return null;
  return db.authToken.findUnique({ where: { tokenHash }, select: { userId: true, newEmail: true } });
}

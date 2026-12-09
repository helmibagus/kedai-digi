import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Token acak URL-safe (default 32 byte → 43 karakter). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/**
 * HMAC-SHA256 dengan pepper server. Dipakai untuk menyimpan token sekali pakai dan
 * identifier (mis. email pada LoginAttempt) tanpa menyimpan nilai aslinya.
 */
export function hmac(input: string, pepper: string): string {
  return createHmac("sha256", pepper).update(input, "utf8").digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

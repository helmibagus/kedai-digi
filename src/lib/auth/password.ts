import "server-only";
import { hash, verify } from "@node-rs/argon2";
import { z } from "zod";

/**
 * Hash password dengan Argon2id (parameter OWASP: m=19 MiB, t=2, p=1).
 */
const ARGON2_OPTIONS = {
  algorithm: 2, // Argon2id
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export const passwordSchema = z
  .string()
  .min(10, "Password minimal 10 karakter.")
  .max(128, "Password maksimal 128 karakter.")
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), "Gunakan kombinasi huruf dan angka.");

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

// Hash dummy untuk menyamakan waktu respons saat email tidak terdaftar.
let dummyHash: Promise<string> | undefined;

export async function verifyPassword(
  passwordHash: string | null | undefined,
  password: string,
): Promise<boolean> {
  if (!passwordHash) {
    dummyHash ??= hashPassword("kedai-digi-dummy-password-1");
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

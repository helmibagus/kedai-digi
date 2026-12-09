import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Enkripsi level aplikasi AES-256-GCM (PRD 6.6, 19).
 *
 * Format envelope (string, aman untuk kolom TEXT):
 *   kd1.<keyVersion>.<iv base64url>.<authTag base64url>.<ciphertext base64url>
 *
 * - IV 12 byte acak per enkripsi (tidak pernah dipakai ulang).
 * - Auth tag 16 byte; data yang diubah sedikit pun gagal didekripsi.
 * - `context` (opsional) diikat sebagai AAD, mis. "delivery:<orderItemId>", sehingga
 *   ciphertext tidak bisa dipindahkan ke record lain.
 * - Key rotation: enkripsi baru memakai versi terbesar; dekripsi memilih kunci sesuai
 *   versi di envelope. Simpan `keyVersion` di record untuk memudahkan re-enkripsi.
 */

const PREFIX = "kd1";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

export type KeyRing = ReadonlyMap<number, Buffer>;

export class EncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EncryptionError";
  }
}

/** Parse "1:base64,2:base64" menjadi key ring. */
export function parseKeyRing(spec: string): KeyRing {
  const ring = new Map<number, Buffer>();
  for (const part of spec.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const sep = trimmed.indexOf(":");
    const version = Number(trimmed.slice(0, sep));
    const key = Buffer.from(trimmed.slice(sep + 1), "base64");
    if (!Number.isInteger(version) || version < 1) {
      throw new EncryptionError("Versi kunci enkripsi tidak valid");
    }
    if (key.length !== KEY_LENGTH) {
      throw new EncryptionError(`Kunci versi ${version} harus 32 byte`);
    }
    if (ring.has(version)) {
      throw new EncryptionError(`Versi kunci ${version} duplikat`);
    }
    ring.set(version, key);
  }
  if (ring.size === 0) throw new EncryptionError("Key ring kosong");
  return ring;
}

export function currentKeyVersion(ring: KeyRing): number {
  return Math.max(...ring.keys());
}

const b64u = (buf: Buffer) => buf.toString("base64url");
const fromB64u = (s: string) => Buffer.from(s, "base64url");

export function encrypt(
  plaintext: string,
  ring: KeyRing,
  context = "",
): { envelope: string; keyVersion: number } {
  const keyVersion = currentKeyVersion(ring);
  const key = ring.get(keyVersion)!;
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_LENGTH });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    envelope: [PREFIX, keyVersion, b64u(iv), b64u(tag), b64u(ciphertext)].join("."),
    keyVersion,
  };
}

export function decrypt(envelope: string, ring: KeyRing, context = ""): string {
  const parts = envelope.split(".");
  if (parts.length !== 5 || parts[0] !== PREFIX) {
    throw new EncryptionError("Format envelope tidak dikenali");
  }
  const keyVersion = Number(parts[1]);
  const key = ring.get(keyVersion);
  if (!key) throw new EncryptionError(`Kunci versi ${keyVersion} tidak tersedia`);
  const iv = fromB64u(parts[2]!);
  const tag = fromB64u(parts[3]!);
  const ciphertext = fromB64u(parts[4]!);
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    throw new EncryptionError("Envelope rusak");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_LENGTH });
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    // Jangan bocorkan detail (padding/tag) ke caller.
    throw new EncryptionError("Dekripsi gagal");
  }
}

/** Versi kunci yang dipakai sebuah envelope (untuk menentukan perlu re-enkripsi). */
export function envelopeKeyVersion(envelope: string): number {
  const v = Number(envelope.split(".")[1]);
  if (!Number.isInteger(v)) throw new EncryptionError("Format envelope tidak dikenali");
  return v;
}

/** Dekripsi lalu enkripsi ulang dengan kunci terbaru (untuk rotasi). */
export function reencrypt(envelope: string, ring: KeyRing, context = "") {
  return encrypt(decrypt(envelope, ring, context), ring, context);
}

/** Buat kunci baru, untuk `pnpm key:generate`. */
export function generateKey(): string {
  return randomBytes(KEY_LENGTH).toString("base64");
}

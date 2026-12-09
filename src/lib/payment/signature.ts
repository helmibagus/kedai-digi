import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Tanda tangan webhook bergaya QRISGate: hex HMAC-SHA256 dari `timestamp + "." + rawBody`.
 * Dipakai juga oleh gateway tiruan (dev/E2E) supaya jalur verifikasinya sama persis.
 */
export function signWebhook(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

export const MAX_WEBHOOK_SKEW_MS = 5 * 60 * 1000;

/** Timestamp detik atau milidetik → milidetik. Null bila bukan angka wajar. */
export function parseTimestamp(raw: string | null): number | null {
  if (!raw || !/^\d{9,14}$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n < 1e12 ? n * 1000 : n;
}

export type SignatureCheck = { ok: true } | { ok: false; reason: string };

export function verifySignature(opts: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: string;
  nowMs: number;
}): SignatureCheck {
  const ts = parseTimestamp(opts.timestamp);
  if (ts === null) return { ok: false, reason: "timestamp tidak ada/tidak valid" };
  if (Math.abs(opts.nowMs - ts) > MAX_WEBHOOK_SKEW_MS) return { ok: false, reason: "timestamp kedaluwarsa" };
  // Contoh kode QRISGate memakai awalan "sha256="; spesifikasinya hex polos. Terima keduanya.
  const given = (opts.signature ?? "")
    .trim()
    .replace(/^sha256=/i, "")
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(given)) return { ok: false, reason: "signature tidak valid" };
  const expected = signWebhook(opts.secret, opts.timestamp!.trim(), opts.rawBody);
  const a = Buffer.from(given, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "signature tidak cocok" };
  return { ok: true };
}

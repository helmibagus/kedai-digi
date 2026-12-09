/**
 * Redaksi data sensitif sebelum masuk log, Sentry, ApiLog, atau analytics (PRD 6.6, 13, 19).
 * Fungsi murni tanpa dependensi server, aman dipakai di client (Sentry browser) dan server.
 */

export const REDACTED = "[REDACTED]";

/** Nama key (case-insensitive, tanpa _ dan -) yang nilainya selalu disembunyikan. */
const SENSITIVE_KEYS = new Set(
  [
    "password",
    "passwordHash",
    "newPassword",
    "currentPassword",
    "confirmPassword",
    "secret",
    "twoFactorSecret",
    "totp",
    "otp",
    "totpCode",
    "recoveryCode",
    "token",
    "accessToken",
    "refreshToken",
    "idToken",
    "sessionToken",
    "apiKey",
    "authorization",
    "cookie",
    "setCookie",
    "xApiKey",
    "ciphertext",
    "deliveryPayload",
    "delivery",
    "credential",
    "credentials",
    "voucherCode",
    "licenseKey",
    "redeemCode",
    "privateKey",
    "seedPhrase",
    "mnemonic",
    "cardNumber",
    "cvv",
    "encryptionKeys",
    "authSecret",
  ].map(normalize),
);

function normalize(key: string) {
  return key.toLowerCase().replace(/[_-]/g, "");
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEYS.has(normalize(key));
}

/** Pola nilai yang disembunyikan walaupun key-nya tidak sensitif. */
const VALUE_PATTERNS: Array<[RegExp, string]> = [
  // Bearer token / basic auth
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`],
  // Envelope terenkripsi Kedai Digi
  [/\bkd1\.\d+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, REDACTED],
  // token=…, secret=…, password=… (query string atau teks bebas)
  [/(\b(?:token|api_?key|key|secret|signature|sig|password)=)[^&\s]+/gi, `$1${REDACTED}`],
];

export function redactString(value: string): string {
  let out = value;
  for (const [re, rep] of VALUE_PATTERNS) out = out.replace(re, rep);
  return out;
}

/** Salin `input` dengan semua key sensitif & pola rahasia disembunyikan. Tahan siklus. */
export function redact<T>(input: T, depth = 0, seen = new WeakSet<object>()): T {
  if (depth > 8) return "[Truncated]" as T;
  if (typeof input === "string") return redactString(input) as T;
  if (input === null || typeof input !== "object") return input;
  if (input instanceof Date) return input;
  if (seen.has(input as object)) return "[Circular]" as T;
  seen.add(input as object);

  if (Array.isArray(input)) {
    return input.map((v) => redact(v, depth + 1, seen)) as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    out[k] = isSensitiveKey(k) ? REDACTED : redact(v, depth + 1, seen);
  }
  return out as T;
}

/** Samarkan email untuk log: "budi.santoso@gmail.com" → "b***@gmail.com". */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!user || !domain) return REDACTED;
  return `${user[0]}***@${domain}`;
}

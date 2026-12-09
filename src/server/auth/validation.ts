import { z } from "zod";

/** Domain email sekali pakai yang diblokir saat registrasi (PRD 19.1). Daftar awal, bisa diperluas. */
export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "10minutemail.com",
  "guerrillamail.com",
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "throwawaymail.com",
  "yopmail.com",
  "trashmail.com",
  "getnada.com",
  "sharklasers.com",
  "dispostable.com",
  "maildrop.cc",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase();
  return Boolean(domain && DISPOSABLE_EMAIL_DOMAINS.has(domain));
}

export const emailSchema = z
  .email("Format email belum benar.")
  .max(254)
  .transform((v) => v.trim().toLowerCase());

/**
 * Hanya izinkan redirect ke path internal (cegah open redirect).
 * "/dashboard/orders" ✓, "//evil.com" ✗, "https://evil.com" ✗.
 */
export function safeCallbackPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\") || /[\u0000-\u001f]/.test(value)) return null;
  if (value.startsWith("/login") || value.startsWith("/register")) return null;
  return value.slice(0, 512);
}

import "server-only";
import { z } from "zod";
import { runtimeDatabaseUrl } from "@/server/database-url";

/**
 * Validasi environment variable sisi server. Gagal cepat saat boot jika ada yang hilang.
 * Daftar lengkap & penjelasan: .env.example
 */
const base64Key = z.string().refine((v) => Buffer.from(v, "base64").length === 32, "harus 32 byte (base64)");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "preview", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),

  DATABASE_URL: z.string().min(1),

  AUTH_SECRET: z.string().min(32),

  /**
   * Kunci enkripsi AES-256-GCM, format "versi:base64", dipisah koma.
   * Contoh: "1:AbC...=,2:XyZ...=". Versi terbesar dipakai untuk enkripsi baru.
   */
  ENCRYPTION_KEYS: z
    .string()
    .min(1)
    .refine(
      (v) =>
        v.split(",").every((part) => {
          const [ver, key] = part.trim().split(":");
          return /^\d+$/.test(ver ?? "") && base64Key.safeParse(key).success;
        }),
      "format harus 'versi:base64key' (32 byte), dipisah koma",
    ),

  /** Pepper HMAC untuk hash token & identifier (bukan kunci enkripsi). */
  HASH_PEPPER: z.string().min(32),

  EMAIL_PROVIDER: z.enum(["resend", "console"]).default("console"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Kedai Digi <no-reply@kedaidigi.com>"),
  EMAIL_REPLY_TO: z.string().optional(),

  CRON_SECRET: z.string().min(16).optional(),

  HSTOCKPLUS_API_KEY: z.string().min(8).optional(),
  HSTOCKPLUS_BASE_URL: z.url().optional(),

  /** QRISGate (https://qrisgate.web.id/docs). Keduanya wajib agar deposit QRIS aktif. */
  QRISGATE_API_KEY: z.string().min(8).optional(),
  QRISGATE_WEBHOOK_SECRET: z.string().min(8).optional(),
  QRISGATE_BASE_URL: z.url().optional(),

  /** Alert admin ke Telegram (opsional, PRD 13). Tanpa keduanya alert hanya lewat email. */
  TELEGRAM_BOT_TOKEN: z.string().min(20).optional(),
  TELEGRAM_ALERT_CHAT_ID: z
    .string()
    .regex(/^-?\d{3,20}$/)
    .optional(),

  /** Cloudflare Turnstile (PRD 19.1). Aktif bila ini + NEXT_PUBLIC_TURNSTILE_SITE_KEY terpasang. */
  TURNSTILE_SECRET_KEY: z.string().min(10).optional(),

  SENTRY_DSN: z.string().optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse({
    ...process.env,
    APP_URL: resolveAppUrl(process.env),
    DATABASE_URL: runtimeDatabaseUrl(process.env),
  });
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Environment variable tidak valid:\n${issues}`);
  }
  if (parsed.data.APP_ENV === "production" && parsed.data.EMAIL_PROVIDER === "console") {
    throw new Error("EMAIL_PROVIDER=console tidak boleh dipakai di production");
  }
  cached = parsed.data;
  return cached;
}

/**
 * URL publik aplikasi. APP_URL eksplisit selalu menang; jika kosong di Vercel, pakai URL
 * production project atau URL branch Preview, sehingga link di email mengarah ke deployment
 * yang benar.
 */
export function resolveAppUrl(e: Record<string, string | undefined>): string | undefined {
  if (e.APP_URL) return e.APP_URL;
  const host =
    e.VERCEL_ENV === "production" ? e.VERCEL_PROJECT_PRODUCTION_URL : (e.VERCEL_BRANCH_URL ?? e.VERCEL_URL);
  return host ? `https://${host}` : undefined;
}

/** Hanya untuk test. */
export function resetEnvCache() {
  cached = undefined;
}

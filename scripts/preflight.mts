/**
 * Cek kesiapan production (PRD §25 Phase 8 & §26). Hanya MEMBACA: tidak mengubah data,
 * dan tidak pernah mencetak nilai rahasia (hanya "terpasang" / "kosong").
 *
 *   vercel env pull .env.production.local --environment=production   # opsional
 *   pnpm ops:preflight                                                 # env + database + repo
 *
 * Keluar dengan kode 1 bila ada item WAJIB yang belum siap.
 */
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "@/server/db";
import { TWO_FACTOR_REQUIRED_ROLES } from "@/server/auth/permissions";
import { BUSINESS_FIELD_LABELS, missingBusinessFields, parseBusiness } from "@/server/legal/business-rules";

type Level = "wajib" | "saran";
const results: Array<{ ok: boolean; level: Level; label: string; detail?: string }> = [];
const check = (level: Level, label: string, ok: boolean, detail?: string) =>
  results.push({ ok, level, label, detail });
const set = (name: string) => Boolean(process.env[name]?.trim());

// ── Environment ──────────────────────────────────────────────
const e = process.env;
check("wajib", "APP_ENV=production", e.APP_ENV === "production", e.APP_ENV ?? "kosong");
check("wajib", "NEXT_PUBLIC_APP_ENV=production", e.NEXT_PUBLIC_APP_ENV === "production");
check("wajib", "APP_URL memakai https", /^https:\/\//.test(e.APP_URL ?? ""));
for (const k of ["AUTH_SECRET", "ENCRYPTION_KEYS", "HASH_PEPPER", "CRON_SECRET"])
  check("wajib", `${k} terpasang`, set(k));
check(
  "wajib",
  "Email via Resend (EMAIL_PROVIDER=resend + RESEND_API_KEY)",
  e.EMAIL_PROVIDER === "resend" && set("RESEND_API_KEY"),
);
check(
  "saran",
  "EMAIL_FROM diatur (domain terverifikasi di Resend)",
  set("EMAIL_FROM") && !/resend\.dev/.test(e.EMAIL_FROM ?? ""),
);
check("wajib", "HStockPlus API key terpasang", set("HSTOCKPLUS_API_KEY"));
check(
  "wajib",
  "QRISGate API key + webhook secret terpasang",
  set("QRISGATE_API_KEY") && set("QRISGATE_WEBHOOK_SECRET"),
);
check(
  "wajib",
  "Cloudflare Turnstile (site key + secret)",
  set("NEXT_PUBLIC_TURNSTILE_SITE_KEY") && set("TURNSTILE_SECRET_KEY"),
);
check("saran", "Sentry DSN (server & browser)", set("SENTRY_DSN") && set("NEXT_PUBLIC_SENTRY_DSN"));
check("saran", "Alert Telegram", set("TELEGRAM_BOT_TOKEN") && set("TELEGRAM_ALERT_CHAT_ID"));
check("saran", "Google Analytics 4", /^G-/.test(e.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? ""));
check("saran", "Verifikasi Google Search Console", set("GOOGLE_SITE_VERIFICATION"));
const keyVersions = (e.ENCRYPTION_KEYS ?? "").split(",").filter(Boolean).length;
check("saran", "ENCRYPTION_KEYS siap rotasi (≥1 versi)", keyVersions >= 1, `${keyVersions} versi`);

// ── Repo ─────────────────────────────────────────────────────
const root = process.cwd();
const migrationDirs = readdirSync(join(root, "prisma/migrations")).filter((d) => /^\d/.test(d));
const registry = readFileSync(join(root, "src/server/payment/registry.ts"), "utf8");
check(
  "wajib",
  "Binance Pay & crypto tetap nonaktif",
  !/binance/i.test(registry.replace(/^\s*(\*|\/\/).*$/gm, "")),
);

// ── Database ─────────────────────────────────────────────────
try {
  const applied = await db.$queryRaw<Array<{ name: string }>>`
    SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`.catch(
    () => null,
  );
  const appliedNames = new Set((applied ?? []).map((a) => a.name));
  const missing = migrationDirs.filter((d) => !appliedNames.has(d));
  check(
    "wajib",
    "Semua migrasi sudah diterapkan",
    applied !== null && missing.length === 0,
    applied === null ? "tabel _prisma_migrations tidak ada" : missing.join(", "),
  );

  const staffWithout2fa = await db.user.count({
    where: { role: { in: [...TWO_FACTOR_REQUIRED_ROLES] }, status: "ACTIVE", twoFactorEnabled: false },
  });
  const superAdmins = await db.user.count({
    where: { role: "SUPER_ADMIN", status: "ACTIVE", twoFactorEnabled: true },
  });
  check("wajib", "Ada SUPER_ADMIN aktif dengan 2FA", superAdmins > 0);
  check(
    "wajib",
    "Semua ADMIN/SUPER_ADMIN memakai 2FA",
    staffWithout2fa === 0,
    `${staffWithout2fa} akun tanpa 2FA`,
  );

  const payment = await db.siteSetting.findUnique({ where: { key: "payment" } });
  const pv = (payment?.value ?? {}) as Record<string, unknown>;
  check("wajib", "Pengaturan pembayaran tersimpan", Boolean(payment));
  check(
    "saran",
    "Batas deposit soft launch rendah (maks ≤ Rp1.000.000)",
    Number(pv.maxDeposit ?? 0) <= 1_000_000,
    String(pv.maxDeposit ?? "-"),
  );

  const business = parseBusiness((await db.siteSetting.findUnique({ where: { key: "business" } }))?.value);
  const missingBiz = missingBusinessFields(business);
  check(
    "wajib",
    "Identitas usaha lengkap (halaman legal, kontak, footer final)",
    missingBiz.length === 0,
    missingBiz.map((k) => BUSINESS_FIELD_LABELS[k]).join(", "),
  );

  const approved = await db.product.count({ where: { status: "APPROVED" } });
  check("wajib", "Ada produk yang sudah dikurasi (APPROVED)", approved > 0, `${approved} produk`);
  const fx = await db.exchangeRate.count();
  check("wajib", "Kurs USD/IDR tersedia", fx > 0);
  const faq = await db.faqItem.count({ where: { status: "PUBLISHED" } });
  check("saran", "FAQ sudah diterbitkan", faq > 0, `${faq} item`);

  const mismatch = await db.$queryRaw<Array<{ n: bigint }>>`
    SELECT count(*)::bigint AS n FROM (
      SELECT w.id FROM "Wallet" w LEFT JOIN "WalletTransaction" t ON t."walletId" = w.id
      GROUP BY w.id, w.balance
      HAVING w.balance <> COALESCE(SUM(CASE WHEN t.direction = 'CREDIT' THEN t.amount ELSE -t.amount END), 0)
    ) x`;
  check("wajib", "Saldo wallet cocok dengan ledger", mismatch[0]!.n === 0n, `${mismatch[0]!.n} selisih`);
} catch (error) {
  check(
    "wajib",
    "Database bisa diakses",
    false,
    error instanceof Error ? error.message.split("\n")[0] : String(error),
  );
} finally {
  await db.$disconnect().catch(() => undefined);
}

// ── Laporan ──────────────────────────────────────────────────
let blocking = 0;
for (const r of results) {
  const mark = r.ok ? "✓" : r.level === "wajib" ? "✗" : "!";
  if (!r.ok && r.level === "wajib") blocking++;
  console.log(`${mark} [${r.level}] ${r.label}${!r.ok && r.detail ? ` — ${r.detail}` : ""}`);
}
console.log(blocking ? `\n${blocking} item wajib belum siap.` : "\nSemua item wajib siap.");
process.exit(blocking ? 1 : 0);

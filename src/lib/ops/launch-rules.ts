import { z } from "zod";

/**
 * Aturan soft launch (PRD §25 Phase 9): pendaftaran hanya dengan kode undangan dan
 * jumlah pelanggan dibatasi. Modul ini murni (tanpa DB/env) agar mudah diuji.
 */

export const LAUNCH_MODES = ["public", "invite"] as const;
export type LaunchMode = (typeof LAUNCH_MODES)[number];

export const launchSettingsSchema = z.object({
  mode: z.enum(LAUNCH_MODES),
  /** HMAC kode undangan; kode aslinya tidak pernah disimpan. */
  inviteCodeHash: z.string().nullable(),
  /** Batas jumlah akun pelanggan selama mode undangan. */
  maxCustomers: z.number().int().min(1).max(100_000),
  /** Awal hypercare (ISO); dipakai untuk menghitung hari ke-N dari 14. */
  startedAt: z.string().nullable(),
});
export type LaunchSettings = z.infer<typeof launchSettingsSchema>;

/** Tanpa pengaturan tersimpan, pendaftaran tetap terbuka (perilaku sebelum Phase 9). */
export const DEFAULT_LAUNCH: LaunchSettings = {
  mode: "public",
  inviteCodeHash: null,
  maxCustomers: 100,
  startedAt: null,
};

export const HYPERCARE_DAYS = 14;

export function parseLaunchSettings(value: unknown): LaunchSettings {
  const parsed = launchSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_LAUNCH;
}

/** Kode undangan: huruf besar, tanpa spasi. "kd beta-01" → "KDBETA-01". */
export function normalizeInviteCode(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, "").toUpperCase() : "";
}

/** Kode baru minimal 6 karakter: huruf, angka, atau tanda hubung. */
export const inviteCodeSchema = z
  .string()
  .transform(normalizeInviteCode)
  .pipe(z.string().regex(/^[A-Z0-9-]{6,40}$/, "Kode 6–40 karakter: huruf, angka, atau tanda hubung."));

export type RegistrationGate =
  | { ok: true }
  | { ok: false; reason: "invite_required" | "invite_invalid" | "quota_full" | "invite_not_configured" };

/**
 * Boleh membuat akun pelanggan baru? Pemeriksaan kuota dilakukan setelah kode valid
 * agar orang tanpa kode tidak bisa mengetahui sisa kuota.
 */
export function registrationGate(
  settings: Pick<LaunchSettings, "mode" | "inviteCodeHash" | "maxCustomers">,
  input: { codeProvided: boolean; codeMatches: boolean; customerCount: number },
): RegistrationGate {
  if (settings.mode === "public") return { ok: true };
  if (!settings.inviteCodeHash) return { ok: false, reason: "invite_not_configured" };
  if (!input.codeProvided) return { ok: false, reason: "invite_required" };
  if (!input.codeMatches) return { ok: false, reason: "invite_invalid" };
  if (input.customerCount >= settings.maxCustomers) return { ok: false, reason: "quota_full" };
  return { ok: true };
}

export const GATE_MESSAGES: Record<Exclude<RegistrationGate, { ok: true }>["reason"], string> = {
  invite_required: "Kedai Digi sedang soft launch. Masukkan kode undangan untuk mendaftar.",
  invite_invalid: "Kode undangan tidak dikenali. Periksa lagi penulisannya.",
  quota_full: "Kuota soft launch sudah penuh. Pendaftaran dibuka untuk umum sebentar lagi.",
  invite_not_configured: "Pendaftaran sedang ditutup sementara. Coba lagi nanti.",
};

/** Hari ke-N hypercare (1-based), atau null bila belum dimulai. */
export function hypercareDay(startedAt: string | null, now: Date): number | null {
  if (!startedAt) return null;
  const start = new Date(startedAt).getTime();
  if (Number.isNaN(start)) return null;
  return Math.max(1, Math.floor((now.getTime() - start) / 86_400_000) + 1);
}

export type GoNoGoInput = {
  day: number | null;
  reconcileMismatchDays: number;
  unknownOrdersOpen: number;
  reviewDepositsOpen: number;
};

/**
 * Syarat otomatis peluncuran publik (PRD Phase 9): dua minggu berjalan, tanpa selisih
 * keuangan, dan antrean uang kosong. Insiden kritis dicek manual dari catatan post-mortem.
 */
export function goNoGo(i: GoNoGoInput): { ready: boolean; blockers: string[] } {
  const blockers: string[] = [];
  if (i.day === null) blockers.push("Hypercare belum dimulai.");
  else if (i.day < HYPERCARE_DAYS) blockers.push(`Baru hari ke-${i.day} dari ${HYPERCARE_DAYS}.`);
  if (i.reconcileMismatchDays > 0)
    blockers.push(`Ada ${i.reconcileMismatchDays} hari dengan selisih rekonsiliasi.`);
  if (i.unknownOrdersOpen > 0) blockers.push(`${i.unknownOrdersOpen} pesanan UNKNOWN belum diselesaikan.`);
  if (i.reviewDepositsOpen > 0) blockers.push(`${i.reviewDepositsOpen} deposit masih menunggu review.`);
  return { ready: blockers.length === 0, blockers };
}

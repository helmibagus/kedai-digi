import { z } from "zod";

/**
 * Identitas usaha untuk halaman legal, footer, dan kontak (PRD 6.9 & §20). Disimpan di
 * SiteSetting "business" agar bisa diisi pemilik tanpa deploy. Modul ini murni (tanpa DB).
 */
export const businessSchema = z.object({
  /** Nama badan usaha atau pemilik usaha perseorangan, sesuai NIB. */
  legalName: z.string().trim().max(120),
  nib: z.string().trim().max(30),
  address: z.string().trim().max(300),
  /** Email layanan pelanggan & pengaduan. */
  email: z.string().trim().max(120),
  /** Nomor WhatsApp Business, format 62…. */
  whatsapp: z.string().trim().max(20),
  /** Jam layanan, mis. "Senin–Sabtu, 09.00–21.00 WIB". */
  hours: z.string().trim().max(80),
  /** Berapa hari data akun pesanan disimpan sebelum dihapus otomatis. */
  deliveryRetentionDays: z.number().int().min(1).max(3650).nullable(),
  /** Tanggal berlaku dokumen legal (YYYY-MM-DD). Berubah = pelanggan baru menyetujui versi baru. */
  effectiveDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});
export type Business = z.infer<typeof businessSchema>;

export const EMPTY_BUSINESS: Business = {
  legalName: "",
  nib: "",
  address: "",
  email: "",
  whatsapp: "",
  hours: "",
  deliveryRetentionDays: null,
  effectiveDate: null,
};

export const BUSINESS_FIELD_LABELS: Record<keyof Business, string> = {
  legalName: "Nama badan usaha",
  nib: "NIB",
  address: "Alamat usaha",
  email: "Email layanan",
  whatsapp: "WhatsApp",
  hours: "Jam layanan",
  deliveryRetentionDays: "Masa simpan data pesanan",
  effectiveDate: "Tanggal berlaku",
};

export function parseBusiness(value: unknown): Business {
  const parsed = businessSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY_BUSINESS;
}

/** Field yang masih kosong. Dokumen legal dianggap final hanya bila daftar ini kosong. */
export function missingBusinessFields(b: Business): Array<keyof Business> {
  return (Object.keys(EMPTY_BUSINESS) as Array<keyof Business>).filter((k) => {
    const v = b[k];
    return v === null || (typeof v === "string" && v.length === 0);
  });
}

/** Versi S&K yang disetujui saat registrasi. Mengikuti tanggal berlaku bila sudah diisi. */
export function termsVersion(b: Pick<Business, "effectiveDate">): string {
  return b.effectiveDate ? `legal-${b.effectiveDate}` : "2026-12-draft";
}

/** "6281234567890" → "+62 812-3456-7890" untuk tampilan. */
export function formatWhatsapp(raw: string): string {
  const d = raw.replace(/\D/g, "");
  if (!d.startsWith("62") || d.length < 10) return raw;
  const local = d.slice(2);
  return `+62 ${local.slice(0, 3)}-${local.slice(3, 7)}-${local.slice(7)}`;
}

/** Validasi input form admin. Field boleh dikosongkan sementara (halaman tetap draf). */
export const businessFormSchema = z.object({
  legalName: z.string().trim().max(120),
  nib: z
    .string()
    .trim()
    .regex(/^(\d{13})?$/, "NIB terdiri dari 13 angka."),
  address: z.string().trim().max(300),
  email: z.union([z.literal(""), z.string().trim().email("Email belum valid.")]),
  whatsapp: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s+-]/g, "").replace(/^0/, "62"))
    .pipe(z.string().regex(/^(62\d{8,13})?$/, "Nomor WhatsApp diawali 62 atau 0, 10–15 digit.")),
  hours: z.string().trim().max(80),
  deliveryRetentionDays: z
    .string()
    .trim()
    .transform((v) => (v ? Number(v) : null))
    .pipe(z.number().int().min(1).max(3650).nullable()),
  effectiveDate: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
    ),
});

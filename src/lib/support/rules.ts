import type { TicketCategory, TicketPriority, TicketStatus } from "@/generated/prisma/enums";

/** Aturan tiket murni (tanpa I/O): label, deteksi kredensial, prioritas otomatis. */

export const TICKET_CATEGORY_LABEL: Record<TicketCategory, string> = {
  ORDER: "Pesanan",
  PAYMENT: "Deposit / pembayaran",
  ACCOUNT: "Akun Kedai Digi",
  // Toko tidak memberi garansi; kategori ini untuk laporan produk bermasalah.
  WARRANTY: "Produk bermasalah",
  OTHER: "Lainnya",
};

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: "Menunggu balasan tim",
  IN_PROGRESS: "Sedang ditangani",
  WAITING_CUSTOMER: "Menunggu balasanmu",
  RESOLVED: "Selesai",
  CLOSED: "Ditutup",
};

/** Label status untuk staf (sudut pandang tim). */
export const TICKET_STATUS_STAFF: Record<TicketStatus, string> = {
  OPEN: "Baru / perlu dibalas",
  IN_PROGRESS: "Diproses",
  WAITING_CUSTOMER: "Menunggu pelanggan",
  RESOLVED: "Selesai",
  CLOSED: "Ditutup",
};

export const TICKET_PRIORITY_LABEL: Record<TicketPriority, string> = {
  NORMAL: "Normal",
  HIGH: "Tinggi (dana)",
  URGENT: "Mendesak (keamanan)",
};

const CREDENTIAL_PATTERNS: RegExp[] = [
  // "password: abc123", "sandi = ...", "pw:..."
  /\b(pass(word)?|kata\s*sandi|sandi|pwd|pw)\s*[:=]\s*\S{3,}/i,
  // "email@domain.com:rahasia" (format akun yang dikirim supplier)
  /[\w.+-]+@[\w-]+(\.[\w-]+)+\s*[:|]\s*\S{4,}/,
  // Kode OTP / 2FA / PIN yang ditulis lengkap
  /\b(otp|2fa|kode\s*verifikasi|pin)\b\D{0,12}\d{4,8}\b/i,
];

/** True bila teks tampak berisi kredensial (PRD 6.9: tiket tidak boleh berisi password). */
export function looksLikeCredential(text: string): boolean {
  return CREDENTIAL_PATTERNS.some((re) => re.test(text));
}

const URGENT_WORDS = /\b(diretas|dibobol|di-?hack|hacked|kebocoran|bocor|penipuan|fraud|dicuri|pencurian)\b/i;

/** Prioritas awal: dugaan keamanan/fraud → URGENT; urusan dana → HIGH. */
export function initialPriority(category: TicketCategory, text: string): TicketPriority {
  if (URGENT_WORDS.test(text)) return "URGENT";
  if (category === "PAYMENT") return "HIGH";
  return "NORMAL";
}

export const CANNED_RESPONSES: Array<{ id: string; label: string; body: string }> = [
  {
    id: "cek",
    label: "Sedang dicek",
    body: "Halo, terima kasih sudah menghubungi Kedai Digi. Kami sedang mengecek pesananmu ke penyedia dan akan mengabari di tiket ini secepatnya.",
  },
  {
    id: "refund",
    label: "Dana dikembalikan",
    body: "Halo, pesananmu tidak bisa diproses oleh penyedia, jadi dananya sudah kami kembalikan ke saldo Kedai Digi. Kamu bisa melihatnya di menu Saldo dan memakainya untuk pembelian lain.",
  },
  {
    id: "garansi",
    label: "Tanpa garansi",
    body: "Halo, mohon maaf, produk di Kedai Digi dijual tanpa garansi seperti tertera di halaman produk dan saat checkout. Kami tetap akan meneruskan laporanmu ke penyedia, tetapi penggantian tidak bisa kami janjikan.",
  },
  {
    id: "deposit",
    label: "Minta bukti deposit",
    body: "Halo, untuk mengecek deposit, mohon kirim kode pembayaran (DEP-…), waktu bayar, aplikasi yang dipakai, dan nominal persis yang dibayar. Jangan kirim password atau kode OTP.",
  },
  {
    id: "keamanan",
    label: "Amankan akun",
    body: "Halo, demi keamanan, segera ganti password akun Kedai Digi-mu, keluar dari semua perangkat di menu Keamanan, dan aktifkan verifikasi dua langkah. Tim Kedai Digi tidak pernah meminta password atau kode OTP.",
  },
];

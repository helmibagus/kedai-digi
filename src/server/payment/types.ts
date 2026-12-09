/**
 * Kontrak payment adapter (PRD 7). Setiap gateway (QRISGate, nanti Midtrans/Xendit/…,
 * Binance Pay, crypto) mengimplementasikan antarmuka yang sama, jadi alur deposit,
 * webhook, dan rekonsiliasi tidak bergantung pada gateway tertentu.
 */

export type CreateQrisInput = {
  /** Referensi internal unik (Payment.reference), dikirim sebagai order id ke gateway. */
  reference: string;
  /** Nominal yang diminta pelanggan (rupiah bulat). */
  amount: bigint;
  customerName: string;
  /** Halaman kembali setelah bayar (bila gateway punya halaman checkout sendiri). */
  returnUrl: string;
  /** Masa berlaku yang diinginkan; gateway boleh menentukan sendiri (expiresAt hasil). */
  expiresInMinutes: number;
};

export type CreatedQris = {
  providerReference: string;
  /** Nominal permintaan sebelum kode unik. */
  baseAmount: bigint;
  /** Kode unik dari gateway (0 bila tidak ada). */
  uniqueCode: bigint;
  /** Nominal yang HARUS dibayar pelanggan (base + kode unik). */
  totalAmount: bigint;
  qrString: string;
  checkoutUrl: string | null;
  expiresAt: Date;
};

/** "other" = event yang tidak kita proses (diterima & dicatat saja). */
export type PaymentEventType = "paid" | "expired" | "cancelled" | "refunded" | "other";

export type PaymentEvent = {
  /** Id unik event dari gateway (kunci idempotensi webhook). */
  eventId: string;
  type: PaymentEventType;
  providerReference: string | null;
  /** Referensi internal yang kita kirim saat membuat pembayaran, bila dikembalikan. */
  reference: string | null;
  /** Nominal yang dibayar menurut gateway. */
  amount: bigint | null;
  paidAt: Date | null;
  /** Payload yang sudah diparse (untuk disimpan sebagai jejak). */
  payload: Record<string, unknown>;
};

export type VerifyResult =
  { ok: true; event: PaymentEvent } | { ok: false; status: 400 | 401; reason: string };

export interface PaymentAdapter {
  readonly code: string;
  readonly name: string;
  readonly method: "QRIS";
  /** False bila gateway tidak punya API cek status (rekonsiliasi harus manual). */
  readonly supportsStatusCheck: boolean;
  createQris(input: CreateQrisInput): Promise<CreatedQris>;
  /** Verifikasi tanda tangan & parse webhook dari body MENTAH (bukan JSON yang diserialisasi ulang). */
  verifyWebhook(rawBody: string, headers: Headers, nowMs?: number): VerifyResult;
}

export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly detail?: { status?: number | null; code?: string },
  ) {
    super(message);
    this.name = "PaymentProviderError";
  }
}

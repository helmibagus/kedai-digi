import type { DepositStatus, WalletTransactionType } from "@/generated/prisma/enums";

export const TX_LABEL: Record<WalletTransactionType, string> = {
  DEPOSIT: "Deposit",
  PURCHASE: "Pembelian",
  REFUND: "Refund",
  ADJUSTMENT: "Penyesuaian",
  DEPOSIT_REVERSAL: "Pembatalan deposit",
};

export const DEPOSIT_STATUS: Record<DepositStatus, { label: string; tone: "ok" | "wait" | "bad" | "muted" }> =
  {
    PENDING: { label: "Dibuat", tone: "wait" },
    WAITING_PAYMENT: { label: "Menunggu pembayaran", tone: "wait" },
    PAID: { label: "Berhasil", tone: "ok" },
    REJECTED: { label: "Ditinjau admin", tone: "bad" },
    EXPIRED: { label: "Kedaluwarsa", tone: "muted" },
    FAILED: { label: "Gagal", tone: "bad" },
    CANCELLED: { label: "Dibatalkan", tone: "muted" },
    REVERSED: { label: "Dikembalikan", tone: "bad" },
  };

export const ADJUSTMENT_STATUS = {
  PENDING: "Menunggu persetujuan",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
} as const;

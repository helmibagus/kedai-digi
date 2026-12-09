import type { DepositStatus, OrderStatus, PaymentStatus } from "@/generated/prisma/enums";
import type { PaymentEventType } from "./types";

/** Pemetaan status Payment → Deposit / Order (Direct Pay), PRD 7.7. */
export const DEPOSIT_FOR_PAYMENT: Record<PaymentStatus, DepositStatus> = {
  PENDING: "PENDING",
  WAITING_PAYMENT: "WAITING_PAYMENT",
  PAID: "PAID",
  EXPIRED: "EXPIRED",
  FAILED: "FAILED",
  REFUNDED: "REVERSED",
};

export const ORDER_FOR_PAYMENT: Record<PaymentStatus, OrderStatus> = {
  PENDING: "PENDING_PAYMENT",
  WAITING_PAYMENT: "PENDING_PAYMENT",
  PAID: "PROCESSING",
  EXPIRED: "CANCELLED",
  FAILED: "CANCELLED",
  REFUNDED: "REFUNDED",
};

export type PaymentTransition =
  /** Ubah status Payment. */
  | { action: "update"; next: PaymentStatus; review: boolean; reason?: string }
  /** Tidak ada perubahan (event ganda / sudah final). */
  | { action: "noop"; reason: string };

/**
 * Status Payment berikutnya untuk sebuah event gateway. Aturan:
 * - paid saat menunggu → PAID.
 * - paid setelah EXPIRED/FAILED → tetap dicatat PAID tapi WAJIB review admin (PRD 7.7:
 *   tidak boleh diabaikan; admin memutuskan kredit ke saldo atau refund).
 * - nominal berbeda → PAID + review (deposit akan REJECTED oleh creditDeposit).
 * - expired/cancelled hanya mengubah pembayaran yang belum dibayar.
 * - refunded hanya untuk yang sudah PAID.
 */
export function transitionFor(
  current: PaymentStatus,
  event: PaymentEventType,
  opts: { amountMatches: boolean },
): PaymentTransition {
  switch (event) {
    case "paid": {
      if (current === "PAID") return { action: "noop", reason: "sudah PAID" };
      if (current === "REFUNDED")
        return { action: "update", next: "PAID", review: true, reason: "dibayar setelah refund" };
      const late = current === "EXPIRED" || current === "FAILED";
      if (!opts.amountMatches)
        return {
          action: "update",
          next: "PAID",
          review: true,
          reason: "nominal dibayar tidak sama dengan tagihan",
        };
      if (late) return { action: "update", next: "PAID", review: true, reason: `dibayar setelah ${current}` };
      return { action: "update", next: "PAID", review: false };
    }
    case "expired":
    case "cancelled":
      if (current === "PENDING" || current === "WAITING_PAYMENT")
        return { action: "update", next: event === "expired" ? "EXPIRED" : "FAILED", review: false };
      return { action: "noop", reason: `status ${current} tidak diubah oleh ${event}` };
    case "refunded":
      if (current === "PAID") return { action: "update", next: "REFUNDED", review: false };
      if (current === "REFUNDED") return { action: "noop", reason: "sudah REFUNDED" };
      return { action: "noop", reason: `refund untuk status ${current} diabaikan` };
    default:
      return { action: "noop", reason: "event tidak diproses" };
  }
}

/** Status Payment yang masih bisa dibayar. */
export function isOpen(status: PaymentStatus): boolean {
  return status === "PENDING" || status === "WAITING_PAYMENT";
}

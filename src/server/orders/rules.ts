import { randomBytes } from "node:crypto";
import type { OrderStatus } from "@/generated/prisma/enums";
import type { SupplierOrderStatus } from "@/server/supplier/types";

export { splitAccount } from "@/shared/orders/account-format";

/**
 * Aturan pesanan murni (tanpa I/O): penomoran, hasil item dari status supplier, status
 * pesanan gabungan, dan nominal refund (PRD 6.10, 10, 23).
 */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** KD-261207-7KQ2MX (tanggal WIB + 6 karakter acak tanpa huruf/angka mirip). */
export function newOrderNumber(now = new Date()): string {
  const wib = new Date(now.getTime() + 7 * 3600_000);
  const ymd = wib.toISOString().slice(2, 10).replace(/-/g, "");
  const tail = Array.from(randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `KD-${ymd}-${tail}`;
}

export function invoiceNumberFor(orderNumber: string): string {
  return orderNumber.replace(/^KD-/, "INV-");
}

export type ItemOutcome =
  /** Belum selesai di supplier. */
  | { kind: "wait" }
  /** Semua unit terkirim. */
  | { kind: "completed"; delivered: number }
  /** Sebagian terkirim; `refundUnits` unit dikembalikan ke saldo. */
  | { kind: "partial"; delivered: number; refundUnits: number }
  /** Tidak ada yang terkirim; refund penuh. */
  | { kind: "failed"; refundUnits: number }
  /** Supplier bilang selesai tapi tanpa data: admin harus memeriksa. */
  | { kind: "unknown"; reason: string };

export function decideOutcome(quantity: number, s: SupplierOrderStatus): ItemOutcome {
  const delivered = s.accounts.length + s.files.length;
  const clampUnits = (n: number) => Math.max(0, Math.min(quantity, n));
  switch (s.state) {
    case "pending":
    case "processing":
      return { kind: "wait" };
    case "completed":
      if (delivered === 0) return { kind: "unknown", reason: "Supplier menandai selesai tanpa data pesanan" };
      return { kind: "completed", delivered };
    case "partial": {
      const refundUnits = clampUnits(s.remains ?? quantity - s.accounts.length);
      if (delivered === 0 && refundUnits === quantity) return { kind: "failed", refundUnits };
      if (refundUnits === 0) return { kind: "completed", delivered };
      return { kind: "partial", delivered, refundUnits };
    }
    case "canceled": {
      if (delivered === 0) return { kind: "failed", refundUnits: quantity };
      const refundUnits = clampUnits(s.remains ?? quantity - s.accounts.length);
      return refundUnits > 0 ? { kind: "partial", delivered, refundUnits } : { kind: "completed", delivered };
    }
  }
}

/** Status pesanan dari status semua itemnya. */
export function aggregateOrderStatus(items: OrderStatus[]): OrderStatus {
  if (items.length === 0) return "PENDING";
  if (items.some((s) => s === "UNKNOWN")) return "UNKNOWN";
  if (items.some((s) => s === "PENDING" || s === "PROCESSING" || s === "PENDING_PAYMENT"))
    return "PROCESSING";
  if (items.every((s) => s === "COMPLETED")) return "COMPLETED";
  if (items.every((s) => s === "FAILED" || s === "CANCELLED" || s === "REFUNDED")) return "FAILED";
  return "PARTIAL";
}

/** Status yang sudah final (tidak akan berubah lewat sinkron supplier). */
export function isFinal(status: OrderStatus): boolean {
  return (
    status === "COMPLETED" ||
    status === "PARTIAL" ||
    status === "FAILED" ||
    status === "CANCELLED" ||
    status === "REFUNDED"
  );
}

/** Penyamaran untuk daftar: "3 akun" / "1 file". */
export function maskedHintFor(accounts: number, files: number): string {
  const parts = [];
  if (accounts) parts.push(`${accounts} akun`);
  if (files) parts.push(`${files} file`);
  return parts.join(" + ") || "Tanpa data";
}

export const ORDER_STATUS_LABEL: Record<
  OrderStatus,
  { label: string; tone: "ok" | "wait" | "bad" | "muted" }
> = {
  PENDING: { label: "Dibuat", tone: "wait" },
  PENDING_PAYMENT: { label: "Menunggu pembayaran", tone: "wait" },
  PROCESSING: { label: "Diproses", tone: "wait" },
  COMPLETED: { label: "Selesai", tone: "ok" },
  PARTIAL: { label: "Sebagian", tone: "bad" },
  FAILED: { label: "Gagal, dana dikembalikan", tone: "bad" },
  CANCELLED: { label: "Dibatalkan", tone: "muted" },
  REFUNDED: { label: "Dikembalikan", tone: "muted" },
  UNKNOWN: { label: "Sedang dicek", tone: "wait" },
};

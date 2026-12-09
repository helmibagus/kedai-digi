"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { canDecideApproval } from "@/lib/auth/permissions";
import { verifyReauthentication } from "@/lib/auth/reauth";
import { requirePermissionOrThrow } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getLogger } from "@/lib/observability/logger";
import {
  AdjustmentError,
  approveAdjustment,
  cancelAdjustment,
  creditDepositManually,
  ManualCreditError,
  rejectAdjustment,
  requestAdjustment,
  setWalletFrozen,
} from "@/lib/wallet/operations";
import { reconcileWallets } from "@/lib/wallet/reconcile";

const log = getLogger({ module: "admin-wallet" });
const uuid = z.string().uuid();

/** Kembali ke halaman wallet (opsional dengan email pelanggan) + kode pesan. */
function back(pesan: string, email?: string | null): never {
  const p = new URLSearchParams({ pesan });
  if (email) p.set("email", email);
  redirect(`/admin/wallet?${p}`);
}

const emailOf = (formData: FormData) => {
  const e = String(formData.get("email") ?? "").trim();
  return z.string().email().safeParse(e).success ? e : null;
};

/** Konfirmasi ulang password (+2FA) untuk aksi yang mengubah saldo/status (PRD 6.4). */
async function reauth(userId: string, formData: FormData, email: string | null) {
  const r = await verifyReauthentication(userId, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok) back(r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal", email);
}

const requestSchema = z.object({
  userId: uuid,
  direction: z.enum(["CREDIT", "DEBIT"]),
  amount: z
    .string()
    .transform((v) => v.replace(/[^\d]/g, ""))
    .pipe(z.string().regex(/^\d{1,9}$/))
    .transform((v) => BigInt(v)),
  reason: z.string().trim().min(5).max(500),
});

export async function requestAdjustmentAction(formData: FormData) {
  const user = await requirePermissionOrThrow("wallet.adjust.request");
  const email = emailOf(formData);
  const parsed = requestSchema.safeParse({
    userId: formData.get("userId"),
    direction: formData.get("direction"),
    amount: String(formData.get("amount") ?? ""),
    reason: formData.get("reason"),
  });
  if (!parsed.success) back("adj-tidak-valid", email);
  try {
    await requestAdjustment({ ...parsed.data, requestedById: user.id });
  } catch (error) {
    if (error instanceof AdjustmentError) back("adj-tidak-valid", email);
    throw error;
  }
  back("adj-diajukan", email);
}

export async function decideAdjustmentAction(formData: FormData) {
  const user = await requirePermissionOrThrow("wallet.adjust.approve");
  const email = emailOf(formData);
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) back("gagal", email);
  const adj = await db.walletAdjustment.findUnique({
    where: { id: id.data },
    select: { requestedById: true },
  });
  if (!adj) back("gagal", email);
  const allowed = canDecideApproval({
    deciderId: user.id,
    deciderRole: user.role,
    requesterId: adj.requestedById,
    approvalPermission: "wallet.adjust.approve",
  });
  if (!allowed.ok) back(allowed.reason === "SELF_APPROVAL" ? "adj-diri-sendiri" : "gagal", email);
  await reauth(user.id, formData, email);

  const intent = formData.get("intent");
  const note = String(formData.get("note") ?? "").trim();
  try {
    if (intent === "approve") {
      await approveAdjustment(id.data, user.id, note);
      back("adj-disetujui", email);
    }
    if (note.length < 3) back("adj-alasan-tolak", email);
    await rejectAdjustment(id.data, user.id, note);
    back("adj-ditolak", email);
  } catch (error) {
    if (error instanceof AdjustmentError) {
      back(
        error.code === "INSUFFICIENT"
          ? "adj-saldo-kurang"
          : error.code === "SAME_PERSON"
            ? "adj-diri-sendiri"
            : "adj-sudah",
        email,
      );
    }
    throw error;
  }
}

export async function cancelAdjustmentAction(formData: FormData) {
  const user = await requirePermissionOrThrow("wallet.adjust.request");
  const email = emailOf(formData);
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) back("gagal", email);
  try {
    await cancelAdjustment(id.data, user.id);
  } catch (error) {
    if (error instanceof AdjustmentError) back("adj-sudah", email);
    throw error;
  }
  back("adj-dibatalkan", email);
}

export async function setFrozenAction(formData: FormData) {
  const user = await requirePermissionOrThrow("wallet.adjust.approve");
  const email = emailOf(formData);
  const userId = uuid.safeParse(formData.get("userId"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!userId.success) back("gagal", email);
  if (reason.length < 5) back("beku-alasan", email);
  await reauth(user.id, formData, email);
  const freeze = formData.get("intent") === "freeze";
  await setWalletFrozen(userId.data, freeze, user.id, reason);
  back(freeze ? "dibekukan" : "diaktifkan", email);
}

export async function runReconcileAction() {
  const user = await requirePermissionOrThrow("deposits.review");
  let pesan = "rekon-ok";
  try {
    const r = await reconcileWallets();
    if (r.mismatches.length) pesan = "rekon-selisih";
    await writeAuditLog({
      actorId: user.id,
      action: "wallet.reconcile.manual",
      entityType: "Wallet",
      entityId: null,
      after: { wallets: r.wallets, mismatches: r.mismatches.length },
    });
  } catch (error) {
    log.error({ err: error }, "rekonsiliasi manual gagal");
    pesan = "rekon-gagal";
  }
  back(pesan);
}

const reviewSchema = z.object({ id: uuid, note: z.string().trim().min(3).max(300) });

/** Tandai deposit bermasalah sudah ditinjau (status tidak berubah; catatan ditambahkan). */
export async function markDepositReviewedAction(formData: FormData) {
  const user = await requirePermissionOrThrow("deposits.review");
  const parsed = reviewSchema.safeParse({ id: formData.get("id"), note: formData.get("note") });
  if (!parsed.success) redirect("/admin/deposits?pesan=catatan");
  await db.$transaction(async (tx) => {
    const d = await tx.deposit.findUnique({ where: { id: parsed.data.id }, select: { reviewNote: true } });
    if (!d) return;
    const note = `${d.reviewNote ? `${d.reviewNote} | ` : ""}Ditinjau: ${parsed.data.note}`.slice(0, 1000);
    await tx.deposit.update({ where: { id: parsed.data.id }, data: { reviewFlag: false, reviewNote: note } });
    await writeAuditLog({
      tx,
      actorId: user.id,
      action: "deposit.review",
      entityType: "Deposit",
      entityId: parsed.data.id,
      reason: parsed.data.note,
    });
  });
  redirect("/admin/deposits?pesan=ditinjau");
}

const manualCreditSchema = z.object({
  id: uuid,
  note: z.string().trim().min(5).max(300),
});

/**
 * Kreditkan deposit kedaluwarsa/gagal/dibatalkan yang ternyata sudah dibayar, setelah
 * admin mencocokkan mutasi di aplikasi merchant. Wajib catatan + re-authentication.
 */
export async function creditDepositManuallyAction(formData: FormData) {
  const user = await requirePermissionOrThrow("deposits.review");
  const parsed = manualCreditSchema.safeParse({ id: formData.get("id"), note: formData.get("note") });
  if (!parsed.success) redirect("/admin/deposits?pesan=catatan-kredit");
  const r = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok)
    redirect(`/admin/deposits?pesan=${r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal"}`);
  try {
    await creditDepositManually(parsed.data.id, { actorId: user.id, note: parsed.data.note });
  } catch (error) {
    if (error instanceof ManualCreditError) redirect("/admin/deposits?pesan=kredit-ditolak");
    log.error({ err: error }, "kredit manual deposit gagal");
    redirect("/admin/deposits?pesan=kredit-gagal");
  }
  redirect("/admin/deposits?pesan=dikreditkan");
}

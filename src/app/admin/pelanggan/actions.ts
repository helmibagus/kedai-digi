"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  addCustomerNote,
  CustomerAdminError,
  resetCustomerTwoFactor,
  setUserSuspended,
  setWalletFrozen,
} from "@/server/admin/customers";
import { verifyReauthentication } from "@/server/auth/reauth";
import { hit } from "@/server/auth/rate-limit";
import { requirePermissionOrThrow } from "@/server/auth/session";
import { findUnverifiedCustomer, sendVerificationEmail } from "@/server/auth/verification";

const uuid = z.string().uuid();
const back = (id: string, pesan: string): never =>
  redirect(`/admin/pelanggan/${id}?pesan=${encodeURIComponent(pesan)}`);

async function guarded(
  permission: "customers.manage" | "customers.reset2fa",
  formData: FormData,
  run: (args: { userId: string; reason: string; actorId: string }) => Promise<unknown>,
  ok: string,
) {
  const user = await requirePermissionOrThrow(permission);
  const id = uuid.parse(formData.get("userId"));
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) back(id, "Tulis alasan (5–300 karakter).");
  const r = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok) back(id, r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal");
  try {
    await run({ userId: id, reason, actorId: user.id });
  } catch (error) {
    if (error instanceof CustomerAdminError) back(id, error.message);
    throw error;
  }
  back(id, ok);
}

export async function freezeWalletAction(formData: FormData) {
  const frozen = formData.get("frozen") === "1";
  await guarded(
    "customers.manage",
    formData,
    (a) => setWalletFrozen({ ...a, frozen }),
    frozen ? "dibekukan" : "dicairkan",
  );
}

export async function suspendUserAction(formData: FormData) {
  const suspended = formData.get("suspended") === "1";
  await guarded(
    "customers.manage",
    formData,
    (a) => setUserSuspended({ ...a, suspended }),
    suspended ? "ditangguhkan" : "diaktifkan",
  );
}

export async function resetTwoFactorAction(formData: FormData) {
  await guarded("customers.reset2fa", formData, (a) => resetCustomerTwoFactor(a), "2fa-direset");
}

export async function addNoteAction(formData: FormData) {
  const user = await requirePermissionOrThrow("customers.view");
  const id = uuid.parse(formData.get("userId"));
  try {
    await addCustomerNote({ userId: id, body: String(formData.get("body") ?? ""), actorId: user.id });
  } catch (error) {
    if (error instanceof CustomerAdminError) back(id, error.message);
    throw error;
  }
  back(id, "catatan");
}

export async function resendVerificationAction(formData: FormData) {
  await requirePermissionOrThrow("customers.view");
  const id = uuid.parse(formData.get("userId"));
  const u = await findUnverifiedCustomer(id);
  if (!u) back(id, "Email pelanggan ini sudah terverifikasi.");
  const limit = await hit(`admin-resend-verify:${id}`, { limit: 3, windowSec: 3600 });
  if (!limit.ok) back(id, "Email verifikasi sudah dikirim beberapa kali. Coba lagi nanti.");
  await sendVerificationEmail(u!);
  back(id, "verifikasi-terkirim");
}

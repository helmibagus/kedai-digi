"use server";

import { saveSiteSettings } from "@/server/ops/site-settings";
import { LOYALTY_TAG, saveLoyaltyConfig } from "@/server/account/loyalty";
import { validateLevels, type LoyaltyLevel } from "@/shared/loyalty";
import { BUSINESS_KEY, BUSINESS_TAG, getBusinessUncached } from "@/server/legal/business";
import { businessFormSchema } from "@/server/legal/business-rules";
import { BLOCKLIST_KEY, BLOCKLIST_TAG, getBlocklistUncached } from "@/server/security/blocklist";
import { invalidEntries, parseEntries } from "@/server/security/blocklist-rules";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { verifyReauthentication } from "@/server/auth/reauth";
import { requirePermissionOrThrow } from "@/server/auth/session";
import { sendAdminAlert } from "@/server/ops/alerts";
import { getLaunchSettings, hashInviteCode, LAUNCH_KEY, LAUNCH_TAG } from "@/server/ops/launch";
import { inviteCodeSchema, LAUNCH_MODES, type LaunchSettings } from "@/server/ops/launch-rules";
import { ALERTS_KEY, getAlertSettings, getMaintenance, MAINTENANCE_KEY } from "@/server/ops/settings";

const back = (pesan: string): never => redirect(`/admin/pengaturan?pesan=${pesan}`);

const schema = z.object({
  message: z.string().trim().max(300),
  supplierBalanceMin: z.coerce.number().min(0).max(100_000),
});

/** Maintenance mode & ambang alert (SUPER_ADMIN, re-auth, AuditLog). */
export async function saveOpsSettingsAction(formData: FormData) {
  const user = await requirePermissionOrThrow("payments.configure");
  const parsed = schema.safeParse({
    message: formData.get("message") ?? "",
    supplierBalanceMin: formData.get("supplierBalanceMin"),
  });
  if (!parsed.success) back("tidak-valid");
  const r = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok) back(r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal");

  const maintenance = {
    enabled: formData.get("maintenance") === "on",
    message: parsed.data!.message || null,
  };
  const alerts = { supplierBalanceMin: parsed.data!.supplierBalanceMin };
  const [beforeM, beforeA] = await Promise.all([getMaintenance(), getAlertSettings()]);
  await saveSiteSettings({
    actorId: user.id,
    settings: [
      { key: MAINTENANCE_KEY, value: maintenance },
      { key: ALERTS_KEY, value: alerts },
    ],
    audit: {
      action: "ops.settings.update",
      entityId: MAINTENANCE_KEY,
      before: { maintenance: beforeM.enabled, supplierBalanceMin: beforeA.supplierBalanceMin },
      after: { maintenance: maintenance.enabled, supplierBalanceMin: alerts.supplierBalanceMin },
    },
  });
  back("disimpan");
}

/** Kirim alert uji ke email SUPER_ADMIN (dan Telegram bila terpasang). */
export async function testAlertAction() {
  const user = await requirePermissionOrThrow("payments.configure");
  const r = await sendAdminAlert({
    kind: "job_failed",
    title: "Alert uji",
    lines: [`Dikirim dari Admin → Pengaturan oleh ${user.email}. Jika ini sampai, saluran alert berfungsi.`],
    dedupeKey: `test:${user.id}`,
    dedupeHours: 0.02,
    ctaPath: "/admin/pengaturan",
  });
  back(r === "sent" ? "uji-terkirim" : r === "deduped" ? "uji-tunggu" : "uji-gagal");
}

const launchSchema = z.object({
  mode: z.enum(LAUNCH_MODES),
  inviteCode: z.union([z.literal(""), inviteCodeSchema]),
  maxCustomers: z.coerce.number().int().min(1).max(100_000),
});

/**
 * Soft launch (PRD §25 Phase 9): mode undangan, kode, kuota, dan mulai hypercare.
 * Kode undangan hanya disimpan sebagai HMAC dan tidak pernah masuk AuditLog.
 */
export async function saveLaunchSettingsAction(formData: FormData) {
  const user = await requirePermissionOrThrow("payments.configure");
  const parsed = launchSchema.safeParse({
    mode: formData.get("mode"),
    inviteCode: String(formData.get("inviteCode") ?? "").trim(),
    maxCustomers: formData.get("maxCustomers"),
  });
  if (!parsed.success) back("launch-tidak-valid");
  const r = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok) back(r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal");

  const { mode, inviteCode, maxCustomers } = parsed.data!;
  const before = await getLaunchSettings();
  const inviteCodeHash = inviteCode ? hashInviteCode(inviteCode) : before.inviteCodeHash;
  if (mode === "invite" && !inviteCodeHash) back("launch-perlu-kode");

  const startHypercare = formData.get("startHypercare") === "on";
  const next: LaunchSettings = {
    mode,
    inviteCodeHash,
    maxCustomers,
    startedAt: startHypercare ? new Date().toISOString() : before.startedAt,
  };
  await saveSiteSettings({
    actorId: user.id,
    settings: [{ key: LAUNCH_KEY, value: next }],
    audit: {
      action: "ops.launch.update",
      entityId: LAUNCH_KEY,
      before: { mode: before.mode, maxCustomers: before.maxCustomers, startedAt: before.startedAt },
      after: {
        mode: next.mode,
        maxCustomers: next.maxCustomers,
        startedAt: next.startedAt,
        inviteCodeChanged: Boolean(inviteCode),
      },
    },
  });
  updateTag(LAUNCH_TAG);
  back("launch-disimpan");
}

/** Identitas usaha untuk halaman legal, kontak, dan footer (PRD 6.9, §20). */
export async function saveBusinessAction(formData: FormData) {
  const user = await requirePermissionOrThrow("payments.configure");
  const field = (k: string) => String(formData.get(k) ?? "");
  const parsed = businessFormSchema.safeParse({
    legalName: field("legalName"),
    nib: field("nib"),
    address: field("address"),
    email: field("email"),
    whatsapp: field("whatsapp"),
    hours: field("hours"),
    deliveryRetentionDays: field("deliveryRetentionDays"),
    effectiveDate: field("effectiveDate"),
  });
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Isian identitas usaha tidak valid.";
    redirect(`/admin/pengaturan?pesan=usaha-tidak-valid&detail=${encodeURIComponent(msg)}`);
  }
  const before = await getBusinessUncached();
  const next = parsed.data!;
  await saveSiteSettings({
    actorId: user.id,
    settings: [{ key: BUSINESS_KEY, value: next }],
    audit: { action: "ops.business.update", entityId: BUSINESS_KEY, before, after: next },
  });
  updateTag(BUSINESS_TAG);
  back("usaha-disimpan");
}

/** Daftar blokir email / domain / IP (PRD 19). Berlaku untuk registrasi dan login pelanggan. */
export async function saveBlocklistAction(formData: FormData) {
  const user = await requirePermissionOrThrow("payments.configure");
  const next = {
    emails: parseEntries(String(formData.get("emails") ?? "")),
    domains: parseEntries(String(formData.get("domains") ?? "")),
    ips: parseEntries(String(formData.get("ips") ?? "")),
  };
  const bad = invalidEntries(next);
  if (bad.length) {
    redirect(
      `/admin/pengaturan?pesan=blokir-tidak-valid&detail=${encodeURIComponent(bad.slice(0, 5).join(", "))}`,
    );
  }
  const before = await getBlocklistUncached();
  await saveSiteSettings({
    actorId: user.id,
    settings: [{ key: BLOCKLIST_KEY, value: next }],
    audit: {
      action: "security.blocklist.update",
      entityId: BLOCKLIST_KEY,
      before: { emails: before.emails.length, domains: before.domains.length, ips: before.ips.length },
      after: next,
    },
  });
  updateTag(BLOCKLIST_TAG);
  back("blokir-disimpan");
}

/**
 * Level pembeli: ambang total belanja & persen diskon per level (SUPER_ADMIN, re-auth,
 * AuditLog). Diskon tetap dibatasi modal + margin minimum saat checkout.
 */
export async function saveLoyaltyAction(formData: FormData) {
  const user = await requirePermissionOrThrow("payments.configure");
  const levels: LoyaltyLevel[] = [];
  for (let i = 1; i <= 10; i += 1) {
    const name = formData.get(`name-${i}`);
    if (name === null) break;
    const minSpent = String(formData.get(`min-${i}`) ?? "").replace(/\D/g, "");
    const pct = Number(String(formData.get(`pct-${i}`) ?? "").replace(",", "."));
    if (!/^\d{1,12}$/.test(minSpent) || !Number.isFinite(pct)) back("level-tidak-valid");
    levels.push({ level: i, name: String(name).trim(), minSpent: BigInt(minSpent), discountBps: Math.round(pct * 100) });
  }
  const err = validateLevels(levels);
  if (err) redirect(`/admin/pengaturan?pesan=level-tidak-valid&detail=${encodeURIComponent(err)}#level`);
  const r = await verifyReauthentication(user.id, {
    password: String(formData.get("password") ?? ""),
    code: String(formData.get("code") ?? "").trim() || undefined,
  });
  if (!r.ok) back(r.reason === "rate_limited" ? "reauth-limit" : "reauth-gagal");
  await saveLoyaltyConfig({ enabled: formData.get("enabled") === "on", levels }, user.id);
  updateTag(LOYALTY_TAG);
  back("level-disimpan");
}

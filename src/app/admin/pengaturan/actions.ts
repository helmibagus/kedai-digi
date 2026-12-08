"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { verifyReauthentication } from "@/lib/auth/reauth";
import { requirePermissionOrThrow } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { sendAdminAlert } from "@/lib/ops/alerts";
import { ALERTS_KEY, getAlertSettings, getMaintenance, MAINTENANCE_KEY } from "@/lib/ops/settings";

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
  await db.$transaction(async (tx) => {
    await tx.siteSetting.upsert({
      where: { key: MAINTENANCE_KEY },
      create: { key: MAINTENANCE_KEY, value: maintenance, updatedById: user.id },
      update: { value: maintenance, updatedById: user.id },
    });
    await tx.siteSetting.upsert({
      where: { key: ALERTS_KEY },
      create: { key: ALERTS_KEY, value: alerts, updatedById: user.id },
      update: { value: alerts, updatedById: user.id },
    });
    await writeAuditLog({
      tx,
      actorId: user.id,
      action: "ops.settings.update",
      entityType: "SiteSetting",
      entityId: MAINTENANCE_KEY,
      before: { maintenance: beforeM.enabled, supplierBalanceMin: beforeA.supplierBalanceMin },
      after: { maintenance: maintenance.enabled, supplierBalanceMin: alerts.supplierBalanceMin },
    });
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

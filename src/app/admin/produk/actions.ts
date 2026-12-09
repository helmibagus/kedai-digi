"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requirePermissionOrThrow } from "@/lib/auth/session";
import {
  approvePendingPrice,
  approveProducts,
  rejectPendingPrice,
  setProductsStatus,
  updateCategory,
} from "@/lib/catalog/curation";
import { revalidateCatalog } from "@/lib/catalog/revalidate";
import { refreshUsdRate, setFxAuto } from "@/lib/catalog/fx";
import { validateTiers, type PricingTier } from "@/lib/catalog/pricing";
import { getPricingConfig, latestFxRate, PRICING_SETTING_KEY } from "@/lib/catalog/settings";
import { SyncInProgressError, syncCatalog } from "@/lib/catalog/sync";
import { writeAuditLog } from "@/lib/audit";
import { db } from "@/lib/db";
import { getLogger } from "@/lib/observability/logger";
import { getSupplierAdapter } from "@/lib/supplier/registry";

const log = getLogger({ module: "admin-catalog" });

const uuid = z.string().uuid();
const reasonSchema = z.string().trim().min(3, "Alasan minimal 3 karakter").max(300);

/** Hanya path admin produk/kategori yang boleh jadi tujuan kembali (cegah open redirect). */
function backTo(formData: FormData, fallback: string): string {
  const raw = String(formData.get("back") ?? "");
  return /^\/admin\/(produk|kategori)(\?[\w=&%.\-+]*)?$/.test(raw) ? raw : fallback;
}

function withNotice(path: string, notice: string, n?: number): string {
  const url = new URL(path, "http://x");
  url.searchParams.set("pesan", notice);
  if (n !== undefined) url.searchParams.set("n", String(n));
  else url.searchParams.delete("n");
  return url.pathname + url.search;
}

function ids(formData: FormData): string[] {
  return formData
    .getAll("id")
    .map(String)
    .filter((v) => uuid.safeParse(v).success);
}

export async function curateProductsAction(formData: FormData) {
  const user = await requirePermissionOrThrow("catalog.manage");
  const back = backTo(formData, "/admin/produk");
  const selected = ids(formData);
  const intent = String(formData.get("intent"));
  if (!selected.length) redirect(withNotice(back, "kosong"));

  if (intent === "approve") {
    const r = await approveProducts(selected, user.id);
    revalidateCatalog({ immediate: true });
    redirect(withNotice(back, r.skipped.length ? "sebagian" : "disetujui", r.changed));
  }
  if (intent === "reject" || intent === "deactivate") {
    const reason = reasonSchema.safeParse(formData.get("reason"));
    if (!reason.success) redirect(withNotice(back, "alasan"));
    const r = await setProductsStatus(
      selected,
      intent === "reject" ? "REJECTED" : "INACTIVE",
      user.id,
      reason.data,
    );
    revalidateCatalog({ immediate: true });
    redirect(withNotice(back, intent === "reject" ? "ditolak" : "dinonaktifkan", r.changed));
  }
  redirect(withNotice(back, "gagal"));
}

export async function reviewPriceAction(formData: FormData) {
  const user = await requirePermissionOrThrow("pricing.manage");
  const back = backTo(formData, "/admin/produk?status=harga");
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) redirect(withNotice(back, "gagal"));
  if (formData.get("intent") === "approve") {
    const ok = await approvePendingPrice(id.data, user.id);
    revalidateCatalog({ immediate: true });
    redirect(withNotice(back, ok ? "harga-disetujui" : "gagal"));
  }
  const reason = reasonSchema.safeParse(formData.get("reason"));
  if (!reason.success) redirect(withNotice(back, "alasan"));
  const ok = await rejectPendingPrice(id.data, user.id, reason.data);
  revalidateCatalog({ immediate: true });
  redirect(withNotice(back, ok ? "harga-ditolak" : "gagal"));
}

export async function syncNowAction(formData: FormData) {
  const user = await requirePermissionOrThrow("catalog.manage");
  const back = backTo(formData, "/admin/produk");
  const adapter = getSupplierAdapter();
  if (!adapter) redirect(withNotice(back, "tanpa-supplier"));
  // Tanpa kurs, semua item non-IDR akan dilewati sinkronisasi.
  if (adapter.currency !== "IDR" && !(await latestFxRate(adapter.currency))) {
    redirect(withNotice(back, "kurs-kosong"));
  }
  try {
    const summary = await syncCatalog(adapter, { actorId: user.id, timeBudgetMs: 25_000 });
    revalidateCatalog({ immediate: true });
    redirect(withNotice(back, summary.done ? "sinkron-selesai" : "sinkron-lanjut", summary.processed));
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof SyncInProgressError) redirect(withNotice(back, "sinkron-berjalan"));
    log.error({ err: error }, "sinkronisasi manual gagal");
    redirect(withNotice(back, "sinkron-gagal"));
  }
}

const categorySchema = z
  .object({
    id: uuid,
    isActive: z.boolean(),
    isBlocked: z.boolean(),
    isFeatured: z.boolean(),
    pricingMode: z.enum(["", "FIXED", "PERCENT", "CUSTOM"]),
    pricingValue: z.string().trim(),
  })
  .transform((v, ctx) => {
    let value: bigint | null = null;
    if (v.pricingMode === "FIXED") {
      if (!/^\d{1,9}$/.test(v.pricingValue)) ctx.addIssue({ code: "custom", message: "nilai" });
      else value = BigInt(v.pricingValue);
    } else if (v.pricingMode === "PERCENT") {
      // Input persen (mis. 12.5) disimpan sebagai basis poin (1250).
      const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(v.pricingValue);
      if (!m) ctx.addIssue({ code: "custom", message: "nilai" });
      else value = BigInt(m[1]) * 100n + BigInt((m[2] ?? "").padEnd(2, "0") || "0");
      if (value !== null && value > 50_000n) ctx.addIssue({ code: "custom", message: "nilai" });
    }
    return {
      id: v.id,
      isActive: v.isActive,
      isBlocked: v.isBlocked,
      isFeatured: v.isFeatured,
      pricingMode: v.pricingMode === "" || v.pricingMode === "CUSTOM" ? null : v.pricingMode,
      pricingValue: value,
    };
  });

export async function updateCategoryAction(formData: FormData) {
  const user = await requirePermissionOrThrow("pricing.manage");
  const back = backTo(formData, "/admin/kategori");
  const parsed = categorySchema.safeParse({
    id: formData.get("id"),
    isActive: formData.get("isActive") === "on",
    isBlocked: formData.get("isBlocked") === "on",
    isFeatured: formData.get("isFeatured") === "on",
    pricingMode: String(formData.get("pricingMode") ?? ""),
    pricingValue: String(formData.get("pricingValue") ?? ""),
  });
  if (!parsed.success) redirect(withNotice(back, "nilai-harga"));
  const { id, ...patch } = parsed.data;
  const ok = await updateCategory(id, patch, user.id);
  revalidateCatalog({ immediate: true });
  redirect(withNotice(back, ok ? "kategori-disimpan" : "gagal"));
}

/** Kurs USD→IDR untuk menghitung modal produk supplier (PRD 14). Disimpan sebagai riwayat. */
const fxSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\./g, "").replace(",", "."))
  .pipe(z.string().regex(/^\d{4,6}(\.\d{1,2})?$/))
  .refine((v) => Number(v) >= 5_000 && Number(v) <= 50_000);

export async function setUsdRateAction(formData: FormData) {
  const user = await requirePermissionOrThrow("pricing.manage");
  const parsed = fxSchema.safeParse(formData.get("rate"));
  if (!parsed.success) redirect("/admin/kategori?pesan=kurs-tidak-valid");
  const previous = await latestFxRate("USD");
  await db.$transaction(async (tx) => {
    const row = await tx.exchangeRate.create({
      data: {
        baseCurrency: "USD",
        quoteCurrency: "IDR",
        rate: parsed.data,
        source: "admin",
        effectiveAt: new Date(),
      },
    });
    await writeAuditLog({
      tx,
      actorId: user.id,
      action: "pricing.fx.update",
      entityType: "ExchangeRate",
      entityId: row.id,
      before: { USD_IDR: previous },
      after: { USD_IDR: parsed.data },
    });
  });
  // Kurs manual tidak boleh ditimpa pembaruan otomatis berikutnya.
  await setFxAuto(false, user.id);
  redirect("/admin/kategori?pesan=kurs-disimpan");
}

/** Ambil kurs terbaru sekarang dan aktifkan lagi mode otomatis. */
export async function refreshFxAction() {
  const user = await requirePermissionOrThrow("pricing.manage");
  await setFxAuto(true, user.id);
  const status = await refreshUsdRate({ actorId: user.id, force: true });
  redirect(`/admin/kategori?pesan=${status.ok ? "kurs-otomatis" : "kurs-otomatis-gagal"}`);
}

/** Persen "12,5" → basis poin 1250; rupiah "50.000" → 50000. */
const percentToBps = (raw: FormDataEntryValue | null): bigint | null => {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(String(raw ?? "").trim());
  return m ? BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0") || "0") : null;
};
const rupiah = (raw: FormDataEntryValue | null): bigint | null => {
  const v = String(raw ?? "")
    .trim()
    .replace(/\./g, "");
  return /^\d{1,9}$/.test(v) ? BigInt(v) : null;
};

/** Markup global berjenjang: 3 jenjang, dua batas modal. */
export async function updateTiersAction(formData: FormData) {
  const user = await requirePermissionOrThrow("pricing.manage");
  const p = [1, 2, 3].map((i) => percentToBps(formData.get(`persen${i}`)));
  const b = [1, 2].map((i) => rupiah(formData.get(`batas${i}`)));
  if (p.some((v) => v === null) || b.some((v) => v === null))
    redirect("/admin/kategori?pesan=jenjang-tidak-valid");
  // "> batas2" berarti jenjang ketiga mulai dari batas2 + 1.
  const tiers: PricingTier[] = [
    { minCost: 0n, bps: p[0]! },
    { minCost: b[0]!, bps: p[1]! },
    { minCost: b[1]! + 1n, bps: p[2]! },
  ];
  if (validateTiers(tiers)) redirect("/admin/kategori?pesan=jenjang-tidak-valid");

  const before = (await getPricingConfig()).tiers;
  await db.$transaction(async (tx) => {
    const row = await tx.siteSetting.findUnique({ where: { key: PRICING_SETTING_KEY } });
    const current = (row?.value as Record<string, unknown> | null) ?? {};
    const value = {
      ...current,
      tiers: tiers.map((t) => ({ minCost: t.minCost.toString(), bps: t.bps.toString() })),
    };
    await tx.siteSetting.upsert({
      where: { key: PRICING_SETTING_KEY },
      create: { key: PRICING_SETTING_KEY, value, updatedById: user.id },
      update: { value, updatedById: user.id },
    });
    const show = (ts: PricingTier[]) =>
      ts.map((t) => ({ minCost: t.minCost.toString(), bps: t.bps.toString() }));
    await writeAuditLog({
      tx,
      actorId: user.id,
      action: "pricing.tiers.update",
      entityType: "SiteSetting",
      entityId: PRICING_SETTING_KEY,
      before: { tiers: show(before) },
      after: { tiers: show(tiers) },
    });
  });
  redirect("/admin/kategori?pesan=jenjang-disimpan");
}

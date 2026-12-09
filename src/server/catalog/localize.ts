import "server-only";
import type { LanguageModel } from "ai";
import { writeAuditLog } from "@/server/audit";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { acquireLease, releaseLease } from "@/server/lease";
import { getLogger } from "@/server/observability/logger";
import { LOCALIZE_MODEL, localizeWithModel } from "./localize-core";

const log = getLogger({ module: "localize" });
const LOCK_KEY = "catalog:localize:lock";

/** Produk yang menunggu terjemahan: konten masih dari supplier, bisa dijual, belum ditolak. */
export const pendingLocalizationWhere: Prisma.ProductWhereInput = {
  contentSource: "SUPPLIER",
  status: { in: ["DRAFT", "APPROVED"] },
  supplierProducts: { some: { isAvailable: true } },
};

export async function countPendingLocalization(): Promise<number> {
  return db.product.count({ where: pendingLocalizationWhere });
}

export class LocalizeBusyError extends Error {
  constructor() {
    super("terjemahan lain sedang berjalan");
    this.name = "LocalizeBusyError";
  }
}

export type LocalizeSummary = {
  done: number;
  failed: number;
  remaining: number;
  inputTokens: number;
  outputTokens: number;
  stoppedReason: string | null;
};

/**
 * Kesalahan yang membuat sisa batch pasti gagal juga (kredensial/kuota AI Gateway).
 * AI SDK bisa membungkus error (retry, cause), jadi periksa rantainya.
 */
export function isFatal(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 4) return false;
  const e = error as {
    name?: string;
    statusCode?: number;
    message?: string;
    cause?: unknown;
    lastError?: unknown;
    errors?: unknown[];
  };
  if (
    /Authentication|Unauthorized|Forbidden|InsufficientFunds|Credit/i.test(e.name ?? "") ||
    e.statusCode === 401 ||
    e.statusCode === 402 ||
    e.statusCode === 403 ||
    /unauthenticated|api key|oidc|insufficient (funds|credit)|credit balance/i.test(e.message ?? "")
  ) {
    return true;
  }
  return (
    isFatal(e.cause, depth + 1) ||
    isFatal(e.lastError, depth + 1) ||
    (Array.isArray(e.errors) && e.errors.some((x) => isFatal(x, depth + 1)))
  );
}

function modelFrom(override?: LanguageModel): LanguageModel {
  return override ?? process.env.LOCALIZE_MODEL ?? LOCALIZE_MODEL;
}

async function localizeOne(
  productId: string,
  model: LanguageModel,
  opts: { force?: boolean; abortSignal?: AbortSignal },
): Promise<{ inputTokens: number; outputTokens: number } | null> {
  const product = await db.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      contentSource: true,
      category: { select: { name: true } },
      supplierProducts: {
        select: {
          rawName: true,
          rawDescription: true,
          rawCategory: true,
          contentHash: true,
          isAvailable: true,
        },
        orderBy: [{ isAvailable: "desc" }, { costIdr: "asc" }],
        take: 1,
      },
    },
  });
  const sp = product?.supplierProducts[0];
  if (!product || !sp) return null;
  if (!opts.force && product.contentSource !== "SUPPLIER") return null;

  // Sumber selalu teks asli supplier, bukan nama tampil yang mungkin sudah diubah.
  const result = await localizeWithModel(
    model,
    {
      name: sp.rawName,
      description: sp.rawDescription,
      category: sp.rawCategory ?? product.category?.name ?? null,
    },
    { abortSignal: opts.abortSignal },
  );

  // Jangan menimpa suntingan admin yang terjadi saat AI sedang bekerja.
  const { count } = await db.product.updateMany({
    where: { id: productId, contentSource: product.contentSource },
    data: {
      name: result.title,
      description: result.descriptionHtml,
      highlights: result.highlights,
      contentSource: "AI",
      localizedAt: new Date(),
      localizedFromHash: sp.contentHash,
    },
  });
  if (!count) return null;
  return { inputTokens: result.inputTokens ?? 0, outputTokens: result.outputTokens ?? 0 };
}

/**
 * Terjemahkan sekumpulan produk dalam batas waktu. Berjalan paralel terbatas; berhenti
 * lebih awal bila kredensial/kuota AI bermasalah agar tidak mengulang kegagalan.
 */
export async function localizeBatch(
  opts: {
    timeBudgetMs?: number;
    limit?: number;
    concurrency?: number;
    actorId?: string | null;
    model?: LanguageModel;
  } = {},
): Promise<LocalizeSummary> {
  const budget = opts.timeBudgetMs ?? 45_000;
  const started = Date.now();
  const lock = await acquireLease(LOCK_KEY, budget + 30_000);
  if (!lock) throw new LocalizeBusyError();

  const summary: LocalizeSummary = {
    done: 0,
    failed: 0,
    remaining: 0,
    inputTokens: 0,
    outputTokens: 0,
    stoppedReason: null,
  };
  const model = modelFrom(opts.model);
  const controller = new AbortController();
  const tried = new Set<string>();

  try {
    const concurrency = Math.max(1, Math.min(opts.concurrency ?? 6, 10));
    const limit = opts.limit ?? 200;
    // Ambil kandidat bertahap; produk yang gagal tidak diambil lagi di batch yang sama.
    while (
      summary.done + summary.failed < limit &&
      Date.now() - started < budget - 8_000 &&
      !summary.stoppedReason
    ) {
      const candidates = await db.product.findMany({
        where: { ...pendingLocalizationWhere, id: { notIn: [...tried] } },
        // Produk yang sudah tampil diterjemahkan lebih dulu.
        // Urutan enum: DRAFT < APPROVED, jadi "desc" = APPROVED lebih dulu.
        orderBy: [{ status: "desc" }, { soldCount: "desc" }, { createdAt: "asc" }],
        select: { id: true },
        take: concurrency,
      });
      if (!candidates.length) break;
      candidates.forEach((c) => tried.add(c.id));

      const results = await Promise.allSettled(
        candidates.map((c) => localizeOne(c.id, model, { abortSignal: controller.signal })),
      );
      for (const [i, r] of results.entries()) {
        if (r.status === "fulfilled") {
          if (r.value) {
            summary.done++;
            summary.inputTokens += r.value.inputTokens;
            summary.outputTokens += r.value.outputTokens;
          }
        } else {
          summary.failed++;
          const e = r.reason as { name?: string; message?: string; statusCode?: number; type?: string };
          log.warn(
            {
              error: {
                name: e?.name,
                type: e?.type,
                statusCode: e?.statusCode,
                message: String(e?.message ?? "").slice(0, 300),
              },
              productId: candidates[i]!.id,
            },
            "terjemahan produk gagal",
          );
          if (isFatal(r.reason)) {
            summary.stoppedReason =
              "AI Gateway menolak permintaan (kredensial atau kuota). Cek AI Gateway di Vercel.";
            controller.abort();
          }
        }
      }
      if (summary.failed > 0 && summary.failed >= Math.max(5, summary.done)) {
        summary.stoppedReason ??= "Terlalu banyak kegagalan; dihentikan sementara.";
      }
    }
  } finally {
    await releaseLease(LOCK_KEY, lock).catch((error) =>
      log.warn({ err: error }, "gagal melepas kunci terjemahan"),
    );
  }

  summary.remaining = await countPendingLocalization();
  if (summary.done || summary.failed) {
    await writeAuditLog({
      actorId: opts.actorId ?? null,
      action: "catalog.localize.batch",
      entityType: "Product",
      entityId: null,
      after: { ...summary, model: typeof model === "string" ? model : "custom" },
    });
  }
  log.info({ ...summary }, "batch terjemahan selesai");
  return summary;
}

/** Terjemahkan ulang satu produk atas permintaan admin (menimpa konten AI/manual). */
export async function relocalizeProduct(productId: string, actorId: string, model?: LanguageModel) {
  const r = await localizeOne(productId, modelFrom(model), { force: true });
  if (r) {
    await writeAuditLog({
      actorId,
      action: "catalog.product.localize",
      entityType: "Product",
      entityId: productId,
      after: { ...r },
    });
  }
  return r !== null;
}

/** Simpan judul/highlight/deskripsi hasil edit admin; menandai konten sebagai MANUAL. */
export async function saveManualProductContent(input: {
  productId: string;
  actorId: string;
  name: string;
  highlights: string[];
  descriptionHtml: string | null;
}) {
  await db.$transaction(async (tx) => {
    const before = await tx.product.findUnique({
      where: { id: input.productId },
      select: { name: true, highlights: true, contentSource: true },
    });
    if (!before) return;
    await tx.product.update({
      where: { id: input.productId },
      data: {
        name: input.name,
        highlights: input.highlights,
        description: input.descriptionHtml,
        contentSource: "MANUAL",
        localizedAt: new Date(),
      },
    });
    await writeAuditLog({
      tx,
      actorId: input.actorId,
      action: "catalog.product.content_edit",
      entityType: "Product",
      entityId: input.productId,
      before,
      after: { name: input.name, highlights: input.highlights, contentSource: "MANUAL" },
    });
  });
}

import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

/** Jumlah baris per tabel di Admin → Log. */
export const LOG_PAGE_SIZE = 100;

export type LogFilter = { q: string; errorsOnly: boolean };

/** AuditLog terbaru; `q` mencocokkan awalan aksi (mis. "wallet."). */
export function listAuditLogs({ q }: Pick<LogFilter, "q">) {
  const where: Prisma.AuditLogWhereInput = q ? { action: { startsWith: q } } : {};
  return db.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: LOG_PAGE_SIZE,
    include: { actor: { select: { email: true } } },
  });
}

/** ApiLog terbaru (request/response sudah di-redact saat ditulis). */
export function listApiLogs({ q, errorsOnly }: LogFilter) {
  const where: Prisma.ApiLogWhereInput = {
    ...(q ? { service: q.toLowerCase() } : {}),
    ...(errorsOnly ? { error: { not: null } } : {}),
  };
  return db.apiLog.findMany({ where, orderBy: { createdAt: "desc" }, take: LOG_PAGE_SIZE });
}

export function listJobRuns({ q, errorsOnly }: LogFilter) {
  return db.jobRun.findMany({
    where: { ...(q ? { job: q } : {}), ...(errorsOnly ? { status: "FAILED" } : {}) },
    orderBy: { startedAt: "desc" },
    take: LOG_PAGE_SIZE,
  });
}

export function listEmailLogs({ q, errorsOnly }: LogFilter) {
  return db.emailLog.findMany({
    where: { ...(q ? { template: q } : {}), ...(errorsOnly ? { status: "FAILED" } : {}) },
    orderBy: { createdAt: "desc" },
    take: LOG_PAGE_SIZE,
  });
}

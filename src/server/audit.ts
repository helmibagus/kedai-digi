import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { redact } from "@/server/observability/redact";
import { getRequestId } from "@/server/observability/request-id";

/**
 * Catat aksi ke AuditLog (append-only; dijaga trigger database).
 * `before`/`after` di-redact otomatis agar rahasia tidak ikut tersimpan.
 */
export async function writeAuditLog(entry: {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  tx?: Prisma.TransactionClient;
}) {
  const client = entry.tx ?? db;
  await client.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      before: entry.before === undefined ? undefined : (redact(entry.before) as Prisma.InputJsonValue),
      after: entry.after === undefined ? undefined : (redact(entry.after) as Prisma.InputJsonValue),
      reason: entry.reason ?? null,
      ip: entry.ip ?? null,
      userAgent: entry.userAgent ?? null,
      requestId: await getRequestId(),
    },
  });
}

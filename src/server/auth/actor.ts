import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { can, isRole, type Permission } from "./permissions";

export class ActorPermissionError extends Error {
  constructor(public readonly permission: Permission) {
    super("Tidak diizinkan");
    this.name = "ActorPermissionError";
  }
}

/**
 * Lapisan kedua di bawah server action: baca role pelaku langsung dari database
 * sehingga operasi sensitif tetap tertolak walaupun dipanggil dari jalur lain
 * (API baru, job, atau action yang lupa memanggil requirePermission).
 */
export async function assertActorCan(
  actorId: string,
  permission: Permission,
  tx: Prisma.TransactionClient = db,
): Promise<void> {
  const actor = await tx.user.findUnique({ where: { id: actorId }, select: { role: true, status: true } });
  if (!actor || actor.status !== "ACTIVE" || !isRole(actor.role) || !can(actor.role, permission)) {
    throw new ActorPermissionError(permission);
  }
}

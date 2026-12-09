import "server-only";
import { can, type Role } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { attentionOrderWhere } from "./overview";

/** Angka antrean untuk lencana di sidebar admin; hanya dihitung untuk menu yang boleh dibuka role. */
export async function getAdminNavCounts(role: Role) {
  const z = Promise.resolve(0);
  const [orders, refunds, deposits, tickets, drafts, adjustments] = await Promise.all([
    can(role, "orders.view") ? db.order.count({ where: attentionOrderWhere() }) : z,
    can(role, "refund.process") ? db.refund.count({ where: { status: "PENDING_APPROVAL" } }) : z,
    can(role, "deposits.review") ? db.deposit.count({ where: { reviewFlag: true } }) : z,
    can(role, "tickets.handle")
      ? db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } })
      : z,
    can(role, "catalog.manage") ? db.product.count({ where: { status: "DRAFT" } }) : z,
    can(role, "wallet.adjust.approve") ? db.walletAdjustment.count({ where: { status: "PENDING" } }) : z,
  ]);
  return {
    "/admin/pesanan": orders + refunds,
    "/admin/deposits": deposits,
    "/admin/tiket": tickets,
    "/admin/produk": drafts,
    "/admin/wallet": adjustments,
  } as Record<string, number>;
}

"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermissionOrThrow } from "@/server/auth/session";
import { replyAsStaff, TICKET_NUMBER_RE, TicketError, updateTicketMeta } from "@/server/support/tickets";

const status = z.enum(["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER", "RESOLVED", "CLOSED"]);
const back = (n: string, pesan: string): never =>
  redirect(`/admin/tiket/${n}?pesan=${encodeURIComponent(pesan)}`);

function ticketNumberOf(formData: FormData): string {
  const n = String(formData.get("ticketNumber") ?? "");
  if (!TICKET_NUMBER_RE.test(n)) redirect("/admin/tiket");
  return n;
}

export async function staffReplyAction(formData: FormData) {
  const user = await requirePermissionOrThrow("tickets.handle");
  const n = ticketNumberOf(formData);
  const next = status.safeParse(formData.get("nextStatus"));
  try {
    await replyAsStaff({
      ticketNumber: n,
      staffId: user.id,
      body: String(formData.get("body") ?? ""),
      internal: formData.get("internal") === "on",
      nextStatus: next.success ? next.data : undefined,
    });
  } catch (error) {
    if (error instanceof TicketError) back(n, error.message);
    throw error;
  }
  back(n, formData.get("internal") === "on" ? "catatan" : "terkirim");
}

export async function updateTicketAction(formData: FormData) {
  await requirePermissionOrThrow("tickets.handle");
  const n = ticketNumberOf(formData);
  const parsed = z
    .object({
      status: status,
      priority: z.enum(["NORMAL", "HIGH", "URGENT"]),
      assignedToId: z.union([z.string().uuid(), z.literal("")]),
    })
    .safeParse({
      status: formData.get("status"),
      priority: formData.get("priority"),
      assignedToId: formData.get("assignedToId") ?? "",
    });
  if (!parsed.success) back(n, "Isian tidak valid.");
  await updateTicketMeta({
    ticketNumber: n,
    status: parsed.data!.status,
    priority: parsed.data!.priority,
    assignedToId: parsed.data!.assignedToId || null,
  });
  back(n, "diperbarui");
}

"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import {
  closeByCustomer,
  createTicket,
  replyAsCustomer,
  TICKET_NUMBER_RE,
  TicketError,
} from "@/server/support/tickets";

const createSchema = z.object({
  category: z.enum(["ORDER", "PAYMENT", "ACCOUNT", "WARRANTY", "OTHER"]),
  subject: z.string(),
  body: z.string(),
  orderNumber: z
    .string()
    .regex(/^KD-\d{6}-[A-Z2-9]{6}$/)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export async function createTicketAction(formData: FormData) {
  const user = await requireUser("/dashboard/bantuan/baru");
  const parsed = createSchema.safeParse({
    category: formData.get("category"),
    subject: formData.get("subject") ?? "",
    body: formData.get("body") ?? "",
    orderNumber: formData.get("orderNumber") ?? "",
  });
  if (!parsed.success)
    redirect("/dashboard/bantuan/baru?galat=Lengkapi%20kategori%2C%20judul%2C%20dan%20pesan.");
  let ticketNumber: string;
  try {
    const t = await createTicket({ userId: user.id, ...parsed.data });
    ticketNumber = t.ticketNumber;
  } catch (error) {
    if (error instanceof TicketError) {
      const q = new URLSearchParams({ galat: error.message, kategori: parsed.data.category });
      if (parsed.data.orderNumber) q.set("pesanan", parsed.data.orderNumber);
      redirect(`/dashboard/bantuan/baru?${q}`);
    }
    throw error;
  }
  redirect(`/dashboard/bantuan/${ticketNumber}?pesan=dibuat`);
}

export async function replyTicketAction(formData: FormData) {
  const user = await requireUser("/dashboard/bantuan");
  const ticketNumber = String(formData.get("ticketNumber") ?? "");
  if (!TICKET_NUMBER_RE.test(ticketNumber)) redirect("/dashboard/bantuan");
  try {
    await replyAsCustomer({ ticketNumber, userId: user.id, body: String(formData.get("body") ?? "") });
  } catch (error) {
    if (error instanceof TicketError)
      redirect(`/dashboard/bantuan/${ticketNumber}?galat=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect(`/dashboard/bantuan/${ticketNumber}?pesan=terkirim`);
}

export async function closeTicketAction(formData: FormData) {
  const user = await requireUser("/dashboard/bantuan");
  const ticketNumber = String(formData.get("ticketNumber") ?? "");
  if (!TICKET_NUMBER_RE.test(ticketNumber)) redirect("/dashboard/bantuan");
  await closeByCustomer(ticketNumber, user.id);
  redirect(`/dashboard/bantuan/${ticketNumber}?pesan=ditutup`);
}

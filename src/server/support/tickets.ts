import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, TicketCategory, TicketPriority, TicketStatus } from "@/generated/prisma/client";
import { hit } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { sendEmail } from "@/server/email/send";
import { sendAdminAlert } from "@/server/ops/alerts";
import { initialPriority, looksLikeCredential } from "@/shared/support/rules";

export class TicketError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TicketError";
  }
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newTicketNumber(now = new Date()): string {
  const ymd = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(2, 10).replace(/-/g, "");
  return `TCK-${ymd}-${Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join("")}`;
}

export const TICKET_NUMBER_RE = /^TCK-\d{6}-[A-Z2-9]{5}$/;

function cleanBody(body: string): string {
  const text = body.replace(/\r\n/g, "\n").trim();
  if (text.length < 10) throw new TicketError("Tulis pesan minimal 10 karakter.");
  if (text.length > 5000) throw new TicketError("Pesan terlalu panjang (maks. 5000 karakter).");
  if (looksLikeCredential(text))
    throw new TicketError(
      "Pesanmu tampak berisi password, data login, atau kode OTP. Hapus dulu bagian itu; cukup sebutkan nomor pesanan atau email akunnya. Tim Kedai Digi tidak pernah meminta password.",
    );
  return text;
}

// ─────────────── Pelanggan ───────────────

export async function createTicket(input: {
  userId: string;
  category: TicketCategory;
  subject: string;
  body: string;
  orderNumber?: string | null;
}) {
  const subject = input.subject.trim();
  if (subject.length < 5 || subject.length > 120) throw new TicketError("Judul 5–120 karakter.");
  if (looksLikeCredential(subject))
    throw new TicketError("Judul tidak boleh berisi password atau data login.");
  const body = cleanBody(input.body);
  const limit = await hit(`ticket:create:${input.userId}`, { limit: 5, windowSec: 3600 });
  if (!limit.ok)
    throw new TicketError("Terlalu banyak tiket baru. Balas tiket yang sudah ada atau coba lagi nanti.");

  let orderId: string | null = null;
  if (input.orderNumber) {
    const order = await db.order.findFirst({
      where: { orderNumber: input.orderNumber, userId: input.userId },
      select: { id: true },
    });
    if (!order) throw new TicketError("Pesanan tidak ditemukan di akunmu.");
    orderId = order.id;
  }
  const priority = initialPriority(input.category, `${subject}\n${body}`);
  const ticket = await db.supportTicket.create({
    data: {
      ticketNumber: newTicketNumber(),
      userId: input.userId,
      orderId,
      subject,
      category: input.category,
      priority,
      messages: { create: { authorId: input.userId, body } },
    },
    select: { ticketNumber: true, priority: true },
  });
  if (priority === "URGENT") {
    await sendAdminAlert({
      kind: "ticket_urgent",
      title: `Tiket mendesak ${ticket.ticketNumber}`,
      lines: ["Pelanggan melaporkan dugaan peretasan, kebocoran, atau penipuan. Tangani segera."],
      dedupeKey: `ticket-urgent:${ticket.ticketNumber}`,
      ctaPath: `/admin/tiket/${ticket.ticketNumber}`,
    });
  }
  return ticket;
}

export async function replyAsCustomer(input: { ticketNumber: string; userId: string; body: string }) {
  const body = cleanBody(input.body);
  const limit = await hit(`ticket:reply:${input.userId}`, { limit: 30, windowSec: 3600 });
  if (!limit.ok) throw new TicketError("Terlalu banyak balasan. Coba lagi nanti.");
  await db.$transaction(async (tx) => {
    const t = await tx.supportTicket.findFirst({
      where: { ticketNumber: input.ticketNumber, userId: input.userId },
      select: { id: true, status: true },
    });
    if (!t) throw new TicketError("Tiket tidak ditemukan.");
    if (t.status === "CLOSED")
      throw new TicketError("Tiket sudah ditutup. Buat tiket baru bila masih ada masalah.");
    await tx.ticketMessage.create({ data: { ticketId: t.id, authorId: input.userId, body } });
    // Balasan pelanggan membuka kembali tiket yang menunggu / sudah selesai.
    await tx.supportTicket.update({
      where: { id: t.id },
      data: {
        status: t.status === "IN_PROGRESS" ? "IN_PROGRESS" : "OPEN",
        ...(t.status === "RESOLVED" ? { resolvedAt: null } : {}),
      },
    });
  });
}

export async function closeByCustomer(ticketNumber: string, userId: string) {
  const n = await db.supportTicket.updateMany({
    where: { ticketNumber, userId, status: { not: "CLOSED" } },
    data: { status: "CLOSED", resolvedAt: new Date() },
  });
  return n.count === 1;
}

export async function listCustomerTickets(userId: string) {
  return db.supportTicket.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      ticketNumber: true,
      subject: true,
      category: true,
      status: true,
      updatedAt: true,
      order: { select: { orderNumber: true } },
    },
  });
}

export async function getCustomerTicket(ticketNumber: string, userId: string) {
  return db.supportTicket.findFirst({
    where: { ticketNumber, userId },
    select: {
      ticketNumber: true,
      subject: true,
      category: true,
      status: true,
      createdAt: true,
      order: { select: { orderNumber: true } },
      messages: {
        where: { isInternal: false },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          body: true,
          createdAt: true,
          authorId: true,
          author: { select: { role: true, name: true } },
        },
      },
    },
  });
}

// ─────────────── Staf ───────────────

export const STAFF_TICKET_FILTERS = ["active", "mine", "waiting", "done", "all"] as const;
export type StaffTicketFilter = (typeof STAFF_TICKET_FILTERS)[number];

export async function listStaffTickets(input: {
  filter: StaffTicketFilter;
  staffId: string;
  q?: string;
  page: number;
}) {
  const size = 50;
  const page = Math.max(1, Math.min(input.page, 500));
  const term = input.q?.trim().slice(0, 100);
  const byFilter: Prisma.SupportTicketWhereInput =
    input.filter === "active"
      ? { status: { in: ["OPEN", "IN_PROGRESS"] } }
      : input.filter === "mine"
        ? { assignedToId: input.staffId, status: { notIn: ["RESOLVED", "CLOSED"] } }
        : input.filter === "waiting"
          ? { status: "WAITING_CUSTOMER" }
          : input.filter === "done"
            ? { status: { in: ["RESOLVED", "CLOSED"] } }
            : {};
  const where: Prisma.SupportTicketWhereInput = term
    ? /^TCK-/i.test(term)
      ? { ticketNumber: term.toUpperCase() }
      : /^KD-/i.test(term)
        ? { order: { orderNumber: term.toUpperCase() } }
        : { user: { email: { contains: term.toLowerCase() } } }
    : byFilter;
  const [items, total, counts] = await Promise.all([
    db.supportTicket.findMany({
      where,
      // Mendesak & dana dulu, lalu yang paling lama menunggu.
      orderBy: [{ priority: "desc" }, { updatedAt: "asc" }],
      skip: (page - 1) * size,
      take: size,
      select: {
        ticketNumber: true,
        subject: true,
        category: true,
        priority: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        firstResponseAt: true,
        user: { select: { email: true } },
        assignedTo: { select: { email: true, name: true } },
        _count: { select: { messages: true } },
      },
    }),
    db.supportTicket.count({ where }),
    db.supportTicket.groupBy({ by: ["status"], _count: true }),
  ]);
  const countOf = (s: TicketStatus[]) =>
    counts.filter((c) => s.includes(c.status)).reduce((a, c) => a + c._count, 0);
  return {
    items,
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / size)),
    activeCount: countOf(["OPEN", "IN_PROGRESS"]),
  };
}

export async function getStaffTicket(ticketNumber: string) {
  return db.supportTicket.findUnique({
    where: { ticketNumber },
    select: {
      id: true,
      ticketNumber: true,
      subject: true,
      category: true,
      priority: true,
      status: true,
      createdAt: true,
      firstResponseAt: true,
      resolvedAt: true,
      assignedToId: true,
      user: { select: { id: true, email: true, name: true } },
      order: { select: { orderNumber: true, status: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          body: true,
          isInternal: true,
          createdAt: true,
          authorId: true,
          author: { select: { email: true, name: true, role: true } },
        },
      },
    },
  });
}

export async function replyAsStaff(input: {
  ticketNumber: string;
  staffId: string;
  body: string;
  internal: boolean;
  nextStatus?: TicketStatus;
}) {
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (body.length < 2 || body.length > 5000) throw new TicketError("Balasan 2–5000 karakter.");
  const t = await db.$transaction(async (tx) => {
    const t = await tx.supportTicket.findUnique({
      where: { ticketNumber: input.ticketNumber },
      select: {
        id: true,
        status: true,
        firstResponseAt: true,
        assignedToId: true,
        subject: true,
        user: { select: { email: true } },
      },
    });
    if (!t) throw new TicketError("Tiket tidak ditemukan.");
    await tx.ticketMessage.create({
      data: { ticketId: t.id, authorId: input.staffId, body, isInternal: input.internal },
    });
    const next: TicketStatus = input.nextStatus ?? (input.internal ? t.status : "WAITING_CUSTOMER");
    await tx.supportTicket.update({
      where: { id: t.id },
      data: {
        status: next,
        ...(!input.internal && !t.firstResponseAt ? { firstResponseAt: new Date() } : {}),
        ...(next === "RESOLVED" || next === "CLOSED" ? { resolvedAt: new Date() } : { resolvedAt: null }),
        ...(!t.assignedToId ? { assignedToId: input.staffId } : {}),
      },
    });
    return t;
  });
  if (!input.internal) {
    // Email hanya pemberitahuan + link; isi balasan dibaca di situs (PRD 6.9).
    await sendEmail({
      to: t.user.email,
      template: "notification",
      props: {
        title: `Balasan baru untuk tiket ${input.ticketNumber}`,
        lines: [`Tim Kedai Digi membalas tiket "${t.subject}".`, "Buka tiket untuk membaca dan membalas."],
        ctaLabel: "Buka tiket",
        ctaPath: `/dashboard/bantuan/${input.ticketNumber}`,
      },
    });
  }
}

export async function updateTicketMeta(input: {
  ticketNumber: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  assignedToId?: string | null;
}) {
  const data: Prisma.SupportTicketUpdateInput = {};
  if (input.status) {
    data.status = input.status;
    data.resolvedAt = input.status === "RESOLVED" || input.status === "CLOSED" ? new Date() : null;
  }
  if (input.priority) data.priority = input.priority;
  if (input.assignedToId !== undefined)
    data.assignedTo = input.assignedToId ? { connect: { id: input.assignedToId } } : { disconnect: true };
  await db.supportTicket.update({ where: { ticketNumber: input.ticketNumber }, data });
}

/** Staf yang bisa ditugasi tiket. */
export async function listTicketHandlers() {
  return db.user.findMany({
    where: { role: { in: ["SUPPORT", "ADMIN", "SUPER_ADMIN"] }, status: "ACTIVE" },
    select: { id: true, email: true, name: true },
    orderBy: { email: "asc" },
  });
}

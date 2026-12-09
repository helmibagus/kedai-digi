import "server-only";
import { updateTag } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { writeAuditLog } from "@/server/audit";
import { slugify } from "@/server/catalog/sync-rules";
import { db } from "@/server/db";
import { markdownExcerpt } from "./markdown";
import { CONTENT_TAG } from "./queries";

/** CMS blog & FAQ (content.manage). Konten publik di-revalidate segera setelah disimpan. */

export class ContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContentError";
  }
}

export const postSchema = z.object({
  title: z.string().trim().min(5, "Judul minimal 5 karakter").max(160),
  slug: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-z0-9-]*$/, "Slug hanya huruf kecil, angka, dan tanda hubung"),
  excerpt: z.string().trim().max(300),
  body: z.string().trim().min(50, "Isi artikel minimal 50 karakter").max(60_000),
  status: z.enum(["DRAFT", "SCHEDULED", "PUBLISHED"]),
  /** "YYYY-MM-DDTHH:mm" dari input datetime-local, WIB. */
  publishAt: z.string().trim().max(20),
  metaTitle: z.string().trim().max(70),
  metaDescription: z.string().trim().max(170),
});
export type PostInput = z.infer<typeof postSchema>;

function parseWib(local: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const d = new Date(`${local}:00+07:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Simpan artikel. Slug dikunci setelah pertama kali tayang agar URL tetap (PRD 17); sebelum
 * itu boleh diubah. Artikel terjadwal butuh waktu tayang di masa depan.
 */
export async function savePost(input: PostInput & { id?: string; actorId: string }) {
  const now = new Date();
  const existing = input.id
    ? await db.blogPost.findUnique({
        where: { id: input.id },
        select: { id: true, slug: true, publishedAt: true, status: true },
      })
    : null;
  if (input.id && !existing) throw new ContentError("Artikel tidak ditemukan");

  // Pernah tayang = punya publishedAt yang sudah lewat (status bisa sudah dikembalikan ke draf).
  const everPublished = Boolean(existing?.publishedAt && existing.publishedAt <= now);
  let slug = slugify(input.slug || input.title, 100);
  if (!slug) throw new ContentError("Slug tidak valid");
  if (everPublished && existing && slug !== existing.slug) slug = existing.slug;

  let publishedAt: Date | null = existing?.publishedAt ?? null;
  if (input.status === "PUBLISHED") publishedAt = everPublished ? publishedAt : now;
  // Draf: artikel yang pernah tayang menyimpan publishedAt agar slug tetap terkunci.
  if (input.status === "SCHEDULED") {
    if (everPublished) throw new ContentError("Artikel ini sudah pernah tayang; pilih Tayang atau Draf.");
    const at = parseWib(input.publishAt);
    if (!at || at <= now) throw new ContentError("Isi waktu tayang di masa depan untuk artikel terjadwal.");
    publishedAt = at;
  }
  if (input.status === "DRAFT" && !everPublished) publishedAt = null;

  const data = {
    title: input.title,
    slug,
    excerpt: input.excerpt || markdownExcerpt(input.body, 200),
    body: input.body,
    status: input.status,
    publishedAt,
    metaTitle: input.metaTitle || null,
    metaDescription: input.metaDescription || null,
  };
  try {
    const saved = existing
      ? await db.blogPost.update({ where: { id: existing.id }, data })
      : await db.blogPost.create({ data: { ...data, authorId: input.actorId } });
    await writeAuditLog({
      actorId: input.actorId,
      action: existing ? "content.post.update" : "content.post.create",
      entityType: "BlogPost",
      entityId: saved.id,
      after: { slug: saved.slug, status: saved.status },
    });
    updateTag(CONTENT_TAG);
    return saved;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new ContentError("Slug sudah dipakai artikel lain.");
    throw error;
  }
}

export async function deleteDraftPost(id: string, actorId: string) {
  const post = await db.blogPost.findUnique({ where: { id }, select: { status: true, publishedAt: true } });
  if (!post) throw new ContentError("Artikel tidak ditemukan");
  if (post.status !== "DRAFT" || post.publishedAt)
    throw new ContentError(
      "Hanya draf yang belum pernah tayang yang bisa dihapus. Jadikan draf untuk menurunkan artikel.",
    );
  await db.blogPost.delete({ where: { id } });
  await writeAuditLog({ actorId, action: "content.post.delete", entityType: "BlogPost", entityId: id });
  updateTag(CONTENT_TAG);
}

export const faqSchema = z.object({
  question: z.string().trim().min(5).max(200),
  answer: z.string().trim().min(10).max(2000),
  group: z.string().trim().max(60),
  sortOrder: z.coerce.number().int().min(0).max(9999),
  status: z.enum(["DRAFT", "PUBLISHED"]),
});

export async function saveFaq(input: z.infer<typeof faqSchema> & { id?: string }) {
  const data = { ...input, group: input.group || null };
  const saved = input.id
    ? await db.faqItem.update({ where: { id: input.id }, data })
    : await db.faqItem.create({ data });
  updateTag(CONTENT_TAG);
  return saved;
}

export async function deleteFaq(id: string) {
  await db.faqItem.delete({ where: { id } });
  updateTag(CONTENT_TAG);
}

/** FAQ awal sesuai kebijakan toko (masuk sebagai DRAF untuk ditinjau dulu). */
export const DEFAULT_FAQ: Array<{ group: string; question: string; answer: string }> = [
  {
    group: "Umum",
    question: "Apa itu Kedai Digi?",
    answer:
      "Kedai Digi adalah toko produk digital untuk pasar Indonesia, terutama akun digital dan layanan digital. Harga yang tampil adalah harga final, dan produk dikirim otomatis ke halaman pesananmu.",
  },
  {
    group: "Pembelian",
    question: "Bagaimana cara membeli?",
    answer:
      "Daftar dan masuk ke akunmu, isi saldo lewat QRIS, lalu pilih produk dan bayar dengan saldo. Setelah pesanan selesai, data produk bisa dibuka di menu Pesanan.",
  },
  {
    group: "Pembelian",
    question: "Berapa lama pesanan diproses?",
    answer:
      "Produk dengan pengiriman otomatis biasanya selesai dalam hitungan detik sampai beberapa menit. Status pesanan diperbarui otomatis di halaman pesanan.",
  },
  {
    group: "Pembelian",
    question: "Apakah produk bergaransi?",
    answer:
      "Tidak. Semua produk di Kedai Digi dijual tanpa garansi, termasuk bila penyedia menyebut adanya garansi. Periksa data segera setelah kamu terima.",
  },
  {
    group: "Pembelian",
    question: "Bagaimana kalau pesanan gagal?",
    answer:
      "Bila pesanan tidak bisa diproses penyedia, dananya otomatis dikembalikan ke saldo Kedai Digi-mu. Bila hanya sebagian yang terkirim, bagian yang tidak terkirim dikembalikan.",
  },
  {
    group: "Saldo & pembayaran",
    question: "Bagaimana cara isi saldo?",
    answer:
      "Buka menu Isi Saldo, pilih nominal, lalu bayar QRIS dari aplikasi bank atau e-wallet. Bayar tepat sesuai nominal yang tampil (termasuk kode unik); saldo masuk otomatis. Batas minimum dan maksimum tampil di halaman Isi Saldo.",
  },
  {
    group: "Saldo & pembayaran",
    question: "Saya sudah bayar QRIS tapi saldo belum masuk. Apa yang harus dilakukan?",
    answer:
      "Tunggu beberapa menit dan jangan bayar ulang. Bila saldo belum masuk, buat tiket di menu Bantuan dengan kode pembayaran (DEP-…), waktu bayar, aplikasi yang dipakai, dan nominalnya.",
  },
  {
    group: "Saldo & pembayaran",
    question: "Apakah saldo bisa dicairkan ke rekening?",
    answer:
      "Tidak. Saldo Kedai Digi hanya bisa dipakai untuk berbelanja di Kedai Digi, termasuk saldo dari refund.",
  },
  {
    group: "Keamanan",
    question: "Apakah data pesanan saya aman?",
    answer:
      "Data akun pesanan disimpan terenkripsi dan hanya bisa dibuka olehmu; setiap pembukaan tercatat. Tim Kedai Digi tidak pernah meminta password atau kode OTP-mu.",
  },
  {
    group: "Bantuan",
    question: "Bagaimana menghubungi tim Kedai Digi?",
    answer:
      "Buat tiket dari menu Bantuan di akunmu dan sertakan nomor pesanan bila ada. Tiket dibalas paling lambat 1×24 jam pada jam operasional; masalah dana diprioritaskan.",
  },
];

export async function seedDefaultFaq(): Promise<number> {
  const existing = await db.faqItem.count();
  if (existing > 0) return 0;
  await db.faqItem.createMany({
    data: DEFAULT_FAQ.map((f, i) => ({ ...f, sortOrder: (i + 1) * 10, status: "DRAFT" as const })),
  });
  updateTag(CONTENT_TAG);
  return DEFAULT_FAQ.length;
}

/** Daftar artikel + jumlah FAQ terbit/draft untuk Admin → Konten. */
export async function getContentOverview() {
  const [posts, faqCount] = await Promise.all([
    db.blogPost.findMany({
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: { id: true, title: true, slug: true, status: true, publishedAt: true, updatedAt: true },
    }),
    db.faqItem.groupBy({ by: ["status"], _count: true }),
  ]);
  const published = faqCount.find((c) => c.status === "PUBLISHED")?._count ?? 0;
  const drafts = faqCount.filter((c) => c.status !== "PUBLISHED").reduce((a, c) => a + c._count, 0);
  return { posts, faq: { published, drafts } };
}

export function getPostForEdit(id: string) {
  return db.blogPost.findUnique({ where: { id } });
}

export function listAllFaq() {
  return db.faqItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
}

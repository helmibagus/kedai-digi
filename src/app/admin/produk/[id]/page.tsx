import { ArrowLeft, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/lib/auth/session";
import { htmlToText } from "@/lib/catalog/localize-core";
import { presentName } from "@/lib/catalog/present";
import { sanitizeDescription } from "@/lib/catalog/rich-text";
import { db } from "@/lib/db";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { relocalizeProductAction, updateProductContentAction } from "../localize-actions";

export const metadata: Metadata = { title: "Edit produk" };
// Terjemahan ulang dengan AI berjalan sebagai Server Action di halaman ini.
export const maxDuration = 60;

const NOTICES: Record<string, { tone: "success" | "warning"; text: string }> = {
  disimpan: {
    tone: "success",
    text: "Perubahan disimpan. Konten ini tidak akan ditimpa sinkron maupun AI otomatis.",
  },
  "ai-ok": { tone: "success", text: "Judul & deskripsi dibuat ulang dengan AI." },
  "ai-gagal": {
    tone: "warning",
    text: "AI belum bisa memproses produk ini sekarang. Coba lagi nanti atau edit manual.",
  },
  "tidak-valid": { tone: "warning", text: "Judul minimal 3 dan maksimal 90 karakter." },
};

const textareaClass =
  "w-full rounded-md border border-input bg-card px-3 py-2 text-body focus-visible:outline-2 focus-visible:outline-ring";

export default function EditProductPage({ params, searchParams }: PageProps<"/admin/produk/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditProduct params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditProduct({
  params,
  searchParams,
}: Pick<PageProps<"/admin/produk/[id]">, "params" | "searchParams">) {
  await requirePermission("catalog.manage");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const product = await db.product.findUnique({
    where: { id },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      highlights: true,
      contentSource: true,
      localizedAt: true,
      status: true,
      sellingPrice: true,
      reviewReason: true,
      category: { select: { name: true } },
      supplierProducts: {
        select: {
          rawName: true,
          rawDescription: true,
          externalId: true,
          supplier: { select: { code: true } },
        },
        take: 1,
      },
    },
  });
  if (!product) notFound();
  const pesan = Array.isArray(sp.pesan) ? sp.pesan[0] : sp.pesan;
  const notice = pesan ? NOTICES[pesan] : undefined;
  const raw = product.supplierProducts[0];
  // Untuk konten yang masih dari supplier, isi formulir dengan versi yang sudah dirapikan.
  const presented = presentName(product.name);
  const highlights = product.highlights.length ? product.highlights : presented.tags;
  const title = product.contentSource === "SUPPLIER" ? presented.title : product.name;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/produk"
        className="inline-flex items-center gap-1 text-label text-primary hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Kembali ke kurasi
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Edit produk</h1>
          <p className="text-body text-muted-foreground">
            {product.category?.name ?? "Tanpa kategori"} · {formatRupiah(product.sellingPrice)} · status{" "}
            {product.status}
            {raw ? ` · ${raw.supplier.code}:${raw.externalId}` : ""}
          </p>
          <p className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
            Konten saat ini:{" "}
            <Badge
              variant={
                product.contentSource === "SUPPLIER"
                  ? "outline"
                  : product.contentSource === "AI"
                    ? "success"
                    : "accent"
              }
            >
              {product.contentSource === "SUPPLIER"
                ? "Teks asli supplier"
                : product.contentSource === "AI"
                  ? "Hasil AI"
                  : "Suntingan manual"}
            </Badge>
            {product.localizedAt ? `diperbarui ${formatDateTimeWib(product.localizedAt)}` : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {product.status === "APPROVED" ? (
            <Button asChild variant="outline">
              <Link href={`/produk/${product.slug}`} target="_blank">
                Lihat di toko
              </Link>
            </Button>
          ) : null}
          <form action={relocalizeProductAction}>
            <input type="hidden" name="id" value={product.id} />
            <Button type="submit" variant="secondary">
              <Sparkles aria-hidden="true" />{" "}
              {product.contentSource === "SUPPLIER" ? "Terjemahkan dengan AI" : "Buat ulang dengan AI"}
            </Button>
          </form>
        </div>
      </div>

      {notice ? (
        <Alert variant={notice.tone} role="status">
          {notice.text}
        </Alert>
      ) : null}
      {product.reviewReason ? (
        <Alert variant="warning" role="status">
          {product.reviewReason}
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <form
          action={updateProductContentAction}
          className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5"
        >
          <input type="hidden" name="id" value={product.id} />
          <div className="flex flex-col gap-1">
            <label htmlFor="title" className="text-label">
              Judul
            </label>
            <Input id="title" name="title" defaultValue={title} minLength={3} maxLength={90} required />
            <span className="text-caption text-muted-foreground">
              Maks. 70 karakter disarankan, tanpa emoji.
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="highlights" className="text-label">
              Yang kamu dapat
            </label>
            <textarea
              id="highlights"
              name="highlights"
              rows={5}
              defaultValue={highlights.join("\n")}
              className={textareaClass}
              aria-describedby="highlights-hint"
            />
            <span id="highlights-hint" className="text-caption text-muted-foreground">
              Satu poin per baris, maks. 6 poin.
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="description" className="text-label">
              Deskripsi
            </label>
            <textarea
              id="description"
              name="description"
              rows={12}
              maxLength={6000}
              defaultValue={htmlToText(product.description)}
              className={textareaClass}
              aria-describedby="description-hint"
            />
            <span id="description-hint" className="text-caption text-muted-foreground">
              Pisahkan paragraf dengan baris kosong. Daftar: awali baris dengan &ldquo;- &rdquo;. Link &amp;
              kontak otomatis dihapus.
            </span>
          </div>
          <div>
            <Button type="submit">Simpan perubahan</Button>
          </div>
        </form>

        <section
          aria-labelledby="asli"
          className="flex flex-col gap-3 rounded-lg border border-dashed border-border bg-card p-5"
        >
          <h2 id="asli" className="text-h3">
            Teks asli supplier
          </h2>
          {raw ? (
            <>
              <p className="text-label">{raw.rawName}</p>
              <div
                className="deskripsi-produk text-caption text-muted-foreground"
                dangerouslySetInnerHTML={{
                  __html: sanitizeDescription(raw.rawDescription) || "<p>(tanpa deskripsi)</p>",
                }}
              />
            </>
          ) : (
            <p className="text-caption text-muted-foreground">Tidak ada data supplier.</p>
          )}
        </section>
      </div>
    </div>
  );
}

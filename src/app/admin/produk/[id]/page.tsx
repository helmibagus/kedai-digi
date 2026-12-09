import { getProductForEdit } from "@/server/catalog/admin-queries";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { AdminHeader } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth/session";
import { htmlToText } from "@/server/catalog/rich-text";
import { presentName } from "@/server/catalog/present";
import { sanitizeDescription } from "@/server/catalog/rich-text";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { updateProductContentAction } from "../content-actions";

export const metadata: Metadata = { title: "Edit produk" };
const NOTICES: Record<string, { tone: "success" | "warning"; text: string }> = {
  disimpan: {
    tone: "success",
    text: "Perubahan disimpan. Konten ini tidak akan ditimpa sinkronisasi supplier.",
  },
  "tidak-valid": { tone: "warning", text: "Judul minimal 3 dan maksimal 90 karakter." },
};

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Menunggu kurasi",
  APPROVED: "Aktif di toko",
  REJECTED: "Ditolak",
  INACTIVE: "Nonaktif",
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
  const product = await getProductForEdit(id);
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
      <AdminHeader
        back={{ href: "/admin/produk", label: "Kembali ke kurasi" }}
        title={title}
        meta={
          <>
            <Pill tone={product.status === "APPROVED" ? "ok" : product.status === "DRAFT" ? "wait" : "muted"}>
              {STATUS_LABEL[product.status]}
            </Pill>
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
            <span className="text-caption text-muted-foreground">
              {product.category?.name ?? "Tanpa kategori"}
            </span>
            <span className="text-caption font-semibold tabular-nums">
              {formatRupiah(product.sellingPrice)}
            </span>
            {raw ? (
              <span className="rounded-md bg-card px-1.5 py-0.5 font-mono text-caption ring-1 ring-garis">
                {raw.supplier.code}:{raw.externalId}
              </span>
            ) : null}
            {product.localizedAt ? (
              <span className="text-caption text-muted-foreground">
                Konten diperbarui {formatDateTimeWib(product.localizedAt)}
              </span>
            ) : null}
          </>
        }
        actions={
          product.status === "APPROVED" ? (
            <Button asChild variant="outline">
              <Link href={`/produk/${product.slug}`} target="_blank">
                Lihat di toko
              </Link>
            </Button>
          ) : null
        }
      />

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
          className="flex flex-col gap-5 rounded-xl border border-garis bg-card p-5 sm:p-6"
        >
          <h2 className="text-h3">Konten di toko</h2>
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
          <div className="sticky bottom-3 -mx-2 flex items-center justify-between gap-3 rounded-lg bg-card/95 px-2 py-2 backdrop-blur">
            <span className="text-caption text-muted-foreground">
              Suntingan manual tidak ditimpa sinkronisasi.
            </span>
            <Button type="submit">Simpan perubahan</Button>
          </div>
        </form>

        <section
          aria-labelledby="asli"
          className="flex flex-col gap-3 self-start rounded-xl border-2 border-dashed border-garis bg-krem/60 p-5 lg:sticky lg:top-8"
        >
          <h2 id="asli" className="text-label font-semibold">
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

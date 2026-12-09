import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { deleteFaqAction, saveFaqAction, seedFaqAction } from "../actions";

export const metadata: Metadata = { title: "FAQ" };

const NOTICE: Record<string, string> = {
  disimpan: "FAQ disimpan.",
  dihapus: "FAQ dihapus.",
  contoh: "FAQ contoh ditambahkan sebagai draf. Tinjau, sesuaikan, lalu ubah statusnya menjadi Tayang.",
  "sudah-ada": "FAQ contoh hanya bisa diisi saat daftar FAQ masih kosong.",
};

export default function FaqAdminPage({ searchParams }: PageProps<"/admin/konten/faq">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FaqAdmin searchParams={searchParams} />
    </Suspense>
  );
}

async function FaqAdmin({ searchParams }: Pick<PageProps<"/admin/konten/faq">, "searchParams">) {
  await requirePermission("content.manage");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const items = await db.faqItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/konten" className="text-caption text-muted-foreground hover:underline">
          ← Konten
        </Link>
        <h1 className="text-h1">FAQ</h1>
        <p className="text-body text-muted-foreground">
          FAQ yang tayang muncul di /faq beserta structured data FAQPage. Urutan kecil tampil lebih dulu.
        </p>
      </div>
      {one(sp.pesan) && NOTICE[one(sp.pesan)!] ? (
        <Alert variant="success">{NOTICE[one(sp.pesan)!]}</Alert>
      ) : null}
      {one(sp.galat) ? <Alert variant="warning">{one(sp.galat)!.slice(0, 200)}</Alert> : null}

      {items.length === 0 ? (
        <form
          action={seedFaqAction}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border bg-card p-4"
        >
          <p className="text-body">Belum ada FAQ. Mulai dari 10 FAQ contoh yang sesuai kebijakan toko?</p>
          <Button type="submit" variant="outline">
            Isi FAQ contoh (draf)
          </Button>
        </form>
      ) : null}

      <ul className="flex flex-col gap-3">
        {items.map((f) => (
          <li key={f.id}>
            <FaqForm item={f} />
          </li>
        ))}
      </ul>
      <section className="flex flex-col gap-2">
        <h2 className="text-h3">Tambah FAQ</h2>
        <FaqForm />
      </section>
    </div>
  );
}

function FaqForm({
  item,
}: {
  item?: {
    id: string;
    question: string;
    answer: string;
    group: string | null;
    sortOrder: number;
    status: string;
  };
}) {
  const key = item?.id ?? "baru";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
      <form action={saveFaqAction} className="flex flex-col gap-2">
        {item ? <input type="hidden" name="id" value={item.id} /> : null}
        <Input
          name="question"
          required
          minLength={5}
          maxLength={200}
          defaultValue={item?.question}
          placeholder="Pertanyaan"
          aria-label="Pertanyaan"
        />
        <textarea
          name="answer"
          required
          minLength={10}
          maxLength={2000}
          rows={3}
          defaultValue={item?.answer}
          placeholder="Jawaban"
          aria-label="Jawaban"
          className="rounded-md border border-input bg-background px-3 py-2 text-body"
        />
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-caption text-muted-foreground" htmlFor={`g-${key}`}>
            Grup
            <Input
              id={`g-${key}`}
              name="group"
              maxLength={60}
              defaultValue={item?.group ?? ""}
              className="w-48"
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-muted-foreground" htmlFor={`o-${key}`}>
            Urutan
            <Input
              id={`o-${key}`}
              name="sortOrder"
              inputMode="numeric"
              defaultValue={String(item?.sortOrder ?? 100)}
              className="w-24"
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-muted-foreground" htmlFor={`s-${key}`}>
            Status
            <select
              id={`s-${key}`}
              name="status"
              defaultValue={item?.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT"}
              className="h-11 rounded-md border border-input bg-background px-2 text-body text-foreground"
            >
              <option value="DRAFT">Draf</option>
              <option value="PUBLISHED">Tayang</option>
            </select>
          </label>
          <Button type="submit" size="sm">
            {item ? "Simpan" : "Tambah"}
          </Button>
        </div>
      </form>
      {item ? (
        <form action={deleteFaqAction}>
          <input type="hidden" name="id" value={item.id} />
          <Button type="submit" variant="ghost" size="sm" className="text-destructive">
            Hapus
          </Button>
        </form>
      ) : null}
    </div>
  );
}

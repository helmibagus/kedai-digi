import { ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import { listAllFaq } from "@/server/content/admin";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { AdminHeader, AdminTabs } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth/session";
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
  const items = await listAllFaq();

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Konten"
        description="FAQ yang tayang muncul di /faq beserta structured data FAQPage. Urutan kecil tampil lebih dulu."
        actions={
          <Button asChild variant="outline">
            <Link href="#faq-baru">Tambah FAQ</Link>
          </Button>
        }
      />
      <AdminTabs
        label="Jenis konten"
        items={[
          { href: "/admin/konten", label: "Blog", active: false },
          { href: "/admin/konten/faq", label: "FAQ", active: true, count: items.length },
        ]}
      />
      {one(sp.pesan) && NOTICE[one(sp.pesan)!] ? (
        <Alert variant="success">{NOTICE[one(sp.pesan)!]}</Alert>
      ) : null}
      {one(sp.galat) ? <Alert variant="warning">{one(sp.galat)!.slice(0, 200)}</Alert> : null}

      {items.length === 0 ? (
        <form
          action={seedFaqAction}
          className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-garis bg-card/60 px-6 py-10 text-center"
        >
          <p className="text-body">Belum ada FAQ. Mulai dari 10 FAQ contoh yang sesuai kebijakan toko?</p>
          <Button type="submit" variant="outline">
            Isi FAQ contoh (draf)
          </Button>
        </form>
      ) : null}

      {items.length ? (
        <ul className="overflow-hidden rounded-xl border border-garis bg-card">
          {items.map((f) => (
            <li key={f.id} className="border-b border-garis last:border-b-0">
              <details className="kd-accordion group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 hover:bg-hijau-muda/40 [&::-webkit-details-marker]:hidden">
                  <span className="w-8 shrink-0 text-caption text-muted-foreground tabular-nums">
                    {f.sortOrder}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-label font-semibold">{f.question}</span>
                    {f.group ? <span className="text-caption text-muted-foreground">{f.group}</span> : null}
                  </span>
                  <Pill tone={f.status === "PUBLISHED" ? "ok" : "wait"}>
                    {f.status === "PUBLISHED" ? "Tayang" : "Draf"}
                  </Pill>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="border-t border-dashed border-garis bg-krem/40 px-5 py-4">
                  <FaqForm item={f} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : null}
      <section
        id="faq-baru"
        className="flex scroll-mt-8 flex-col gap-3 rounded-xl border border-garis bg-card p-5"
      >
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
    <div className="flex flex-col gap-2">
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
          className="rounded-lg border border-input bg-card px-3 py-2 text-body"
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
              className="h-11 rounded-lg border border-input bg-card px-2 text-body text-foreground"
            >
              <option value="DRAFT">Draf</option>
              <option value="PUBLISHED">Tayang</option>
            </select>
          </label>
          <Button type="submit">{item ? "Simpan" : "Tambah"}</Button>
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

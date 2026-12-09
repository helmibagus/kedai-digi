import { PenLine } from "lucide-react";
import type { Metadata } from "next";
import { getContentOverview } from "@/server/content/admin";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { AdminEmpty, AdminHeader, AdminTabs } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib } from "@/shared/format";

export const metadata: Metadata = { title: "Konten" };

const STATUS = { DRAFT: "Draf", SCHEDULED: "Terjadwal", PUBLISHED: "Tayang" } as const;

export default function ContentPage({ searchParams }: PageProps<"/admin/konten">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/admin/konten">, "searchParams">) {
  await requirePermission("content.manage");
  const sp = await searchParams;
  const pesan = Array.isArray(sp.pesan) ? sp.pesan[0] : sp.pesan;
  const {
    posts,
    faq: { published, drafts },
  } = await getContentOverview();

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Konten"
        description="Blog dan FAQ. Tautkan produk/kategori di artikel untuk internal linking."
        actions={
          <Button asChild>
            <Link href="/admin/konten/blog/baru">
              <PenLine aria-hidden="true" /> Tulis artikel
            </Link>
          </Button>
        }
      />
      <AdminTabs
        label="Jenis konten"
        items={[
          { href: "/admin/konten", label: "Blog", active: true, count: posts.length },
          {
            href: "/admin/konten/faq",
            label: `FAQ${drafts ? ` (${drafts} draf)` : ""}`,
            active: false,
            count: published,
          },
        ]}
      />
      {pesan === "dihapus" ? <Alert variant="success">Draf dihapus.</Alert> : null}
      {posts.length === 0 ? (
        <AdminEmpty
          title="Belum ada artikel."
          body="Artikel blog membantu pembeli menemukan toko lewat mesin pencari."
          action={
            <Button asChild variant="outline">
              <Link href="/admin/konten/blog/baru">Tulis artikel pertama</Link>
            </Button>
          }
        />
      ) : (
        <ul className="overflow-hidden rounded-xl border border-garis bg-card">
          {posts.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center gap-3 border-b border-garis px-5 py-4 transition-colors last:border-b-0 hover:bg-hijau-muda/40"
            >
              <div className="min-w-0 flex-1">
                <Link
                  href={`/admin/konten/blog/${p.id}`}
                  className="text-label font-semibold text-foreground hover:text-hijau-kedai hover:underline"
                >
                  {p.title}
                </Link>
                <p className="flex flex-wrap gap-x-4 text-caption text-muted-foreground">
                  <span className="font-mono">/blog/{p.slug}</span>
                  <span>Diubah {formatDateTimeWib(p.updatedAt)}</span>
                  {p.publishedAt ? <span>Tayang {formatDateTimeWib(p.publishedAt)}</span> : null}
                </p>
              </div>
              <Pill tone={p.status === "DRAFT" ? "wait" : "ok"}>{STATUS[p.status]}</Pill>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

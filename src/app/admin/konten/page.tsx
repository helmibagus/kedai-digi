import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTimeWib } from "@/lib/format";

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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Konten</h1>
          <p className="text-body text-muted-foreground">
            Blog dan FAQ. Tautkan produk/kategori di artikel untuk internal linking.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/admin/konten/faq">
              FAQ ({published} tayang{drafts ? `, ${drafts} draf` : ""})
            </Link>
          </Button>
          <Button asChild>
            <Link href="/admin/konten/blog/baru">Tulis artikel</Link>
          </Button>
        </div>
      </div>
      {pesan === "dihapus" ? <Alert variant="success">Draf dihapus.</Alert> : null}
      {posts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Belum ada artikel.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {posts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <Link href={`/admin/konten/blog/${p.id}`} className="text-label underline">
                  {p.title}
                </Link>
                <p className="text-caption text-muted-foreground">
                  /blog/{p.slug} · diubah {formatDateTimeWib(p.updatedAt)}
                  {p.publishedAt ? ` · tayang ${formatDateTimeWib(p.publishedAt)}` : ""}
                </p>
              </div>
              <Pill tone={p.status === "DRAFT" ? "muted" : undefined}>{STATUS[p.status]}</Pill>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

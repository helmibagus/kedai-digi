import type { Metadata } from "next";
import { getPostForEdit } from "@/server/content/admin";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageSkeleton } from "@/components/account/app-shell";
import { PostEditor } from "@/components/admin/post-editor";
import { Pill } from "@/components/admin/pill";
import { AdminHeader } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/server/auth/session";
import { deletePostAction, savePostAction } from "../../actions";

export const metadata: Metadata = { title: "Artikel" };

export default function EditPostPage({ params, searchParams }: PageProps<"/admin/konten/blog/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditPost params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** Sudah pernah tayang (URL harus tetap). */
function wentLive(publishedAt: Date | null): boolean {
  return publishedAt !== null && publishedAt.getTime() <= Date.now();
}

/** "YYYY-MM-DDTHH:mm" WIB untuk input datetime-local. */
function toWibLocal(d: Date | null): string {
  if (!d) return "";
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 16);
}

async function EditPost({ params, searchParams }: PageProps<"/admin/konten/blog/[id]">) {
  await requirePermission("content.manage");
  const { id } = await params;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const isNew = id === "baru";
  if (!isNew && !z.string().uuid().safeParse(id).success) notFound();
  const post = isNew ? null : await getPostForEdit(id);
  if (!isNew && !post) notFound();
  const live = post && post.status !== "DRAFT" && wentLive(post.publishedAt);
  const slugLocked = wentLive(post?.publishedAt ?? null);

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        back={{ href: "/admin/konten", label: "Semua artikel" }}
        title={isNew ? "Artikel baru" : "Edit artikel"}
        meta={
          post ? (
            <Pill tone={post.status === "DRAFT" ? "wait" : "ok"}>
              {post.status === "DRAFT" ? "Draf" : live ? "Tayang" : "Terjadwal"}
            </Pill>
          ) : null
        }
        actions={
          live && post ? (
            <Button asChild variant="outline">
              <Link href={`/blog/${post.slug}`} target="_blank">
                Lihat di situs
              </Link>
            </Button>
          ) : null
        }
      />
      {one(sp.pesan) === "disimpan" ? <Alert variant="success">Artikel disimpan.</Alert> : null}
      {one(sp.galat) ? <Alert variant="warning">{one(sp.galat)!.slice(0, 200)}</Alert> : null}
      <PostEditor
        action={savePostAction}
        post={{
          id: post?.id,
          title: post?.title ?? "",
          slug: post?.slug ?? "",
          slugLocked,
          excerpt: post?.excerpt ?? "",
          body: post?.body ?? "",
          status: post?.status ?? "DRAFT",
          publishAt: toWibLocal(post?.publishedAt ?? null),
          metaTitle: post?.metaTitle ?? "",
          metaDescription: post?.metaDescription ?? "",
        }}
      />
      {post && !post.publishedAt ? (
        <form action={deletePostAction}>
          <input type="hidden" name="id" value={post.id} />
          <Button type="submit" variant="ghost" size="sm" className="text-destructive">
            Hapus draf
          </Button>
        </form>
      ) : null}
    </div>
  );
}

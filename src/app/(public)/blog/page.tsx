import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { Pagination } from "@/components/catalog/pagination";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { formatDateWib } from "@/shared/format";
import { listPublishedPosts } from "@/server/content/queries";

export const metadata: Metadata = {
  title: "Blog — panduan akun digital & produk digital",
  description:
    "Panduan dan tips seputar akun digital, layanan digital, dan cara aman membeli produk digital di Kedai Digi.",
  alternates: { canonical: "/blog" },
};

export default function BlogPage({ searchParams }: PageProps<"/blog">) {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
        <Breadcrumbs items={[{ href: "/", label: "Beranda" }, { label: "Blog" }]} path="/blog" />
        <div className="flex flex-col gap-2">
          <h1 className="text-h1">Blog Kedai Digi</h1>
          <p className="max-w-2xl text-body text-muted-foreground">
            Panduan memilih, memakai, dan mengamankan akun digital, plus kabar terbaru dari Kedai Digi.
          </p>
        </div>
        <Suspense fallback={<p className="text-body text-muted-foreground">Memuat artikel…</p>}>
          <Posts searchParams={searchParams} />
        </Suspense>
      </div>
    </Storefront>
  );
}

async function Posts({ searchParams }: Pick<PageProps<"/blog">, "searchParams">) {
  const sp = await searchParams;
  await connection();
  const page = Number(Array.isArray(sp.hal) ? sp.hal[0] : sp.hal) || 1;
  const data = await listPublishedPosts(page);
  if (data.items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
        Artikel pertama segera terbit. Sementara itu,{" "}
        <Link href="/produk" className="underline">
          lihat produk digital kami
        </Link>
        .
      </p>
    );
  }
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2">
        {data.items.map((p) => (
          <li key={p.slug}>
            <article className="flex h-full flex-col gap-2 rounded-lg border border-border bg-card p-5">
              <time dateTime={p.publishedAt?.toISOString()} className="text-caption text-muted-foreground">
                {p.publishedAt ? formatDateWib(p.publishedAt) : ""}
              </time>
              <h2 className="text-h3">
                <Link href={`/blog/${p.slug}`} className="hover:underline">
                  {p.title}
                </Link>
              </h2>
              {p.excerpt ? <p className="text-body text-muted-foreground">{p.excerpt}</p> : null}
            </article>
          </li>
        ))}
      </ul>
      <Pagination
        page={data.page}
        pageCount={data.pageCount}
        hrefFor={(n) => (n === 1 ? "/blog" : `/blog?hal=${n}`)}
      />
    </>
  );
}

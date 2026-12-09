import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductLogo } from "@/components/catalog/product-logo";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { JsonLd } from "@/components/seo/json-ld";
import { presentCategory, presentName } from "@/server/catalog/present";
import { internalLinks, markdownExcerpt, renderMarkdown } from "@/server/content/markdown";
import { getLinkedCatalog, getPublishedPost } from "@/server/content/queries";
import { formatDateWib, formatRupiah } from "@/shared/format";
import { articleLd } from "@/server/seo/json-ld";

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) notFound();
  const description = post.metaDescription ?? post.excerpt ?? markdownExcerpt(post.body);
  return {
    title: post.metaTitle ?? post.title,
    description,
    alternates: { canonical: post.canonicalUrl ?? `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.title,
      description,
      publishedTime: post.publishedAt?.toISOString(),
      modifiedTime: post.updatedAt.toISOString(),
    },
  };
}

export default function BlogPostPage({ params }: PageProps<"/blog/[slug]">) {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
        <Suspense fallback={<p className="text-body text-muted-foreground">Memuat artikel…</p>}>
          <Post params={params} />
        </Suspense>
      </div>
    </Storefront>
  );
}

async function Post({ params }: Pick<PageProps<"/blog/[slug]">, "params">) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post || !post.publishedAt) notFound();
  const html = renderMarkdown(post.body);
  const linked = await getLinkedCatalog(internalLinks(post.body));

  return (
    <>
      <JsonLd
        data={articleLd({
          slug: post.slug,
          title: post.title,
          description: post.metaDescription ?? post.excerpt,
          publishedAt: post.publishedAt,
          updatedAt: post.updatedAt,
          authorName: post.author?.name ?? null,
        })}
      />
      <Breadcrumbs
        items={[{ href: "/", label: "Beranda" }, { href: "/blog", label: "Blog" }, { label: post.title }]}
        path={`/blog/${post.slug}`}
      />
      <article className="flex flex-col gap-4">
        <header className="flex flex-col gap-2">
          <h1 className="text-h1 text-balance">{post.title}</h1>
          <p className="text-caption text-muted-foreground">
            <time dateTime={post.publishedAt.toISOString()}>{formatDateWib(post.publishedAt)}</time>
            {post.author?.name ? ` · ${post.author.name}` : ""}
          </p>
        </header>
        {/* Markdown dirender lalu disanitasi (allowlist) di server — lihat content/markdown.ts. */}
        <div className="artikel" dangerouslySetInnerHTML={{ __html: html }} />
      </article>

      {linked.products.length || linked.categories.length ? (
        <aside aria-labelledby="terkait" className="flex flex-col gap-3 border-t border-border pt-6">
          <h2 id="terkait" className="text-h3">
            Disebut di artikel ini
          </h2>
          {linked.products.length ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {linked.products.map((p) => (
                <li key={p.slug}>
                  <Link
                    href={`/produk/${p.slug}`}
                    className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 hover:bg-secondary/50"
                  >
                    <ProductLogo category={p.category?.name} name={p.name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label">{presentName(p.name).title}</span>
                      <span className="text-caption text-primary">{formatRupiah(p.sellingPrice)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {linked.categories.length ? (
            <p className="flex flex-wrap gap-2">
              {linked.categories.map((c) => (
                <Link
                  key={c.slug}
                  href={`/kategori/${c.slug}`}
                  className="rounded-full border border-border px-3 py-1 text-caption hover:bg-secondary"
                >
                  {presentCategory(c.name)}
                </Link>
              ))}
            </p>
          ) : null}
        </aside>
      ) : null}
    </>
  );
}

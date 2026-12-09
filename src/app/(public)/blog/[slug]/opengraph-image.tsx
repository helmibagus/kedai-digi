import { getPublishedPost } from "@/lib/content/queries";
import { formatDateWib } from "@/lib/format";
import { OG_SIZE, renderOg } from "@/lib/seo/og";

export const alt = "Artikel blog Kedai Digi";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  return renderOg({
    title: post?.title ?? "Blog Kedai Digi",
    eyebrow: "Blog",
    footer: post?.publishedAt ? `Kedai Digi · ${formatDateWib(post.publishedAt)}` : undefined,
  });
}

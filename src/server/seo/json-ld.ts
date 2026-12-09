import { BRAND, publicSiteUrl } from "@/server/brand";

/**
 * Structured data schema.org (PRD 17): Organization, WebSite, BreadcrumbList, FAQPage,
 * Article. Product + Offer dibuat di halaman produk.
 */

type Json = Record<string, unknown>;

const abs = (path: string) => (path.startsWith("http") ? path : `${publicSiteUrl()}${path}`);

export function organizationLd(): Json {
  const base = publicSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${base}/#organization`,
    name: BRAND.name,
    url: base,
    logo: `${base}/brand/kedai-digi-app-icon.svg`,
    slogan: BRAND.tagline,
    areaServed: "ID",
  };
}

export function websiteLd(): Json {
  const base = publicSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${base}/#website`,
    name: BRAND.name,
    url: base,
    inLanguage: "id-ID",
    publisher: { "@id": `${base}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${base}/produk?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export type Crumb = { href?: string; label: string };

/** BreadcrumbList; item terakhir (halaman ini) boleh tanpa href. */
export function breadcrumbLd(items: Crumb[], currentPath?: string): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      ...(c.href ? { item: abs(c.href) } : currentPath ? { item: abs(currentPath) } : {}),
    })),
  };
}

export function faqLd(items: Array<{ question: string; answer: string }>): Json {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}

export function articleLd(a: {
  slug: string;
  title: string;
  description: string | null;
  publishedAt: Date;
  updatedAt: Date;
  authorName: string | null;
  image?: string | null;
}): Json {
  const base = publicSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title.slice(0, 110),
    description: a.description ?? undefined,
    datePublished: a.publishedAt.toISOString(),
    dateModified: a.updatedAt.toISOString(),
    inLanguage: "id-ID",
    mainEntityOfPage: `${base}/blog/${a.slug}`,
    ...(a.image ? { image: abs(a.image) } : {}),
    author: a.authorName ? { "@type": "Person", name: a.authorName } : { "@id": `${base}/#organization` },
    publisher: { "@id": `${base}/#organization` },
  };
}

/** Serialisasi aman untuk <script type="application/ld+json"> (escape `<`). */
export function serializeLd(data: Json | Json[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

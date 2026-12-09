import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * Markdown artikel → HTML aman. Ditulis staf, tetap disanitasi (allowlist) karena tampil
 * publik. Gambar hanya dari situs sendiri (CSP img-src 'self'). Link luar diberi
 * rel="noopener nofollow" dan dibuka di tab baru.
 */
export function renderMarkdown(md: string): string {
  const raw = marked.parse(md, { async: false, gfm: true, breaks: false }) as string;
  return sanitizeHtml(raw, {
    allowedTags: [
      "h2",
      "h3",
      "h4",
      "p",
      "br",
      "hr",
      "ul",
      "ol",
      "li",
      "strong",
      "em",
      "b",
      "i",
      "a",
      "blockquote",
      "code",
      "pre",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "img",
    ],
    allowedAttributes: {
      a: ["href", "title", "rel", "target"],
      img: ["src", "alt", "title"],
      th: ["align"],
      td: ["align"],
    },
    allowedSchemes: ["https", "http", "mailto"],
    allowedSchemesByTag: { img: [] },
    allowProtocolRelative: false,
    transformTags: {
      // h1 artikel adalah judul halaman; turunkan heading di isi.
      h1: "h2",
      a: (tagName, attribs) => {
        const href = attribs.href ?? "";
        const external = /^https?:\/\//i.test(href);
        return {
          tagName,
          attribs: external ? { ...attribs, rel: "noopener nofollow", target: "_blank" } : attribs,
        };
      },
    },
    exclusiveFilter: (frame) => frame.tag === "img" && !(frame.attribs.src ?? "").startsWith("/"),
  });
}

/** Ringkasan teks polos dari markdown (meta description / kartu). */
export function markdownExcerpt(md: string, max = 160): string {
  const text = sanitizeHtml(marked.parse(md, { async: false }) as string, {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, " ")
    .trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** Slug produk & kategori yang ditautkan di artikel (untuk "Produk terkait"). */
export function internalLinks(md: string): { products: string[]; categories: string[] } {
  const products = new Set<string>();
  const categories = new Set<string>();
  for (const m of md.matchAll(
    /\]\((?:https?:\/\/[^)\s/]+)?\/(produk|kategori)\/([a-z0-9-]{1,200})\/?(?:[?#][^)]*)?\)/g,
  )) {
    (m[1] === "produk" ? products : categories).add(m[2]!);
  }
  return { products: [...products].slice(0, 12), categories: [...categories].slice(0, 6) };
}

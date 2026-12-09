import sanitizeHtml from "sanitize-html";
import { cleanText, mentionsWarranty } from "./present";

/**
 * Deskripsi supplier berupa HTML bebas (inline style, link ke situs lain, heading besar).
 * Diubah ke subset aman: paragraf, daftar, tebal/miring, heading kecil. Semua atribut
 * dibuang dan link dijadikan teks biasa (tidak mengarahkan pembeli ke supplier/pihak lain).
 */
const ALLOWED = ["p", "br", "ul", "ol", "li", "strong", "em", "h3", "h4"];

/**
 * Kebijakan toko tanpa garansi: baris/blok berisi janji garansi, penggantian, atau
 * refund dari supplier dibuang agar pembeli tidak salah paham.
 */
function dropWarrantyLines(tag: string, inner: string): string {
  const text = (h: string) => h.replace(/<[^>]+>/g, " ");
  if (!mentionsWarranty(text(inner))) return `<${tag}>${inner}</${tag}>`;
  const kept = inner
    .split(/<br\s*\/?>/i)
    .filter((line) => !mentionsWarranty(text(line)) && text(line).trim());
  return kept.length ? `<${tag}>${kept.join("<br>")}</${tag}>` : "";
}

export function sanitizeDescription(html: string | null | undefined): string {
  if (!html?.trim()) return "";
  const looksHtml = /<\/?[a-z][\s\S]*?>/i.test(html);
  const source = looksHtml
    ? html
    : html
        .split(/\n{2,}/)
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
        .join("");

  const clean = sanitizeHtml(source, {
    allowedTags: ALLOWED,
    allowedAttributes: {},
    // Isi tag berbahaya dibuang seluruhnya, bukan hanya tag-nya.
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "object", "svg", "math"],
    disallowedTagsMode: "discard",
    transformTags: {
      h1: "h3",
      h2: "h3",
      h5: "h4",
      h6: "h4",
      b: "strong",
      i: "em",
      div: "p",
    },
    textFilter: (text) => stripContacts(text.replace(/\u00A0/g, " ")),
  });

  return (
    clean
      // Label kontak yang tertinggal setelah kontaknya dibuang ("Support:", "Telegram:").
      .replace(
        /<(p|li|h3|h4)>\s*(?:support|contact|contacts|kontak|cs|admin|telegram|whatsapp|wa|discord|email|e-mail)\s*:?\s*(?:or|atau|,)?\s*<\/\1>/gi,
        "",
      )
      .replace(/<(p|li|h3|h4)>([\s\S]*?)<\/\1>/gi, (_m, tag: string, inner: string) =>
        dropWarrantyLines(tag, inner),
      )
      .replace(/<(ul|ol)>\s*<\/\1>/gi, "")
      .replace(/<p>\s*(<br\s*\/?>\s*)*<\/p>/g, "")
      .replace(/(<br\s*\/?>\s*){3,}/g, "<br><br>")
      .trim()
  );
}

/**
 * Kontak & tautan dari penjual (URL, t.me, email, @handle) dibuang agar pembeli tidak
 * diarahkan bertransaksi di luar Kedai Digi.
 */
const CONTACT_PATTERNS = [
  /\b(?:https?:\/\/|www\.)\S+/gi,
  /\b(?:t\.me|wa\.me|telegram\.me|discord\.gg)\/\S*/gi,
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g,
  /(^|[\s(])@[A-Za-z0-9_]{3,32}\b/g,
];

export function stripContacts(text: string): string {
  let out = text;
  for (const re of CONTACT_PATTERNS)
    out = out.replace(re, (_m, lead?: string) => (typeof lead === "string" ? lead : ""));
  return out.replace(/[ \t]{2,}/g, " ");
}

/** Ringkasan teks polos (untuk meta description / kartu), tanpa tag dan emoji. */
export function plainSummary(html: string | null | undefined, max = 160): string {
  if (!html) return "";
  const text = cleanText(
    sanitizeHtml(html.replace(/<(br|\/p|\/li|\/h\d)\s*\/?>/gi, " "), {
      allowedTags: [],
      allowedAttributes: {},
    })
      .replace(/&nbsp;| /g, " ")
      .replace(/&amp;/g, "&"),
  );
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

/** Teks polos dari formulir admin (paragraf + daftar "- ") → HTML aman. */
export function textToHtml(text: string): string {
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const bullets = lines.filter((l) => /^[-*•]\s+/.test(l));
    if (bullets.length && bullets.length === lines.length) {
      out.push(`<ul>${lines.map((l) => `<li>${esc(l.replace(/^[-*•]\s+/, ""))}</li>`).join("")}</ul>`);
    } else if (bullets.length) {
      // Paragraf diikuti daftar dalam satu blok.
      const head = lines.filter((l) => !/^[-*•]\s+/.test(l));
      out.push(`<p>${head.map(esc).join("<br>")}</p>`);
      out.push(`<ul>${bullets.map((l) => `<li>${esc(l.replace(/^[-*•]\s+/, ""))}</li>`).join("")}</ul>`);
    } else {
      out.push(`<p>${lines.map(esc).join("<br>")}</p>`);
    }
  }
  return sanitizeDescription(out.join(""));
}

/** Kebalikan textToHtml, untuk formulir edit admin. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  const safe = sanitizeDescription(html);
  return safe
    .replace(/<li>/g, "- ")
    .replace(/<\/li>/g, "\n")
    .replace(/<\/?(ul|ol)>/g, "\n")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/(p|h3|h4)>/g, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function esc(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

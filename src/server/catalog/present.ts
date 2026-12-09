/**
 * Penyajian data produk supplier agar mudah dibaca (modul murni, tanpa I/O).
 *
 * Nama dari supplier sering berisi emoji, huruf "fancy" Unicode (𝗧𝗘𝗟𝗘𝗚𝗥𝗔𝗠), dan atribut
 * yang dipisah "|". Data asli tetap disimpan apa adanya; pembersihan hanya saat tampil,
 * sehingga aturan baru langsung berlaku untuk semua produk tanpa sinkron ulang.
 */

// Emoji & simbol piktografik, variation selector, ZWJ, keycap, tanda centang/bintang dekoratif.
// Juga simbol & dingbat (★☆✦✪ dsb., U+2600–27BF) dan bintang/panah dekoratif (U+2B00–2BFF).
const PICTO =
  /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}]/gu;
const SEPARATORS = /\s*(?:\||•|·|◆|►|➤|—|–\s)\s*/;
const MAX_TITLE = 80;
const MAX_TAG = 48;
const MAX_TAGS = 6;

/** Hapus emoji, normalkan huruf fancy (NFKC), rapikan spasi & tanda baca di tepi. */
export function cleanText(input: string): string {
  return input
    .normalize("NFKC")
    .replace(PICTO, " ")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—|:;,.!]+|[\s\-–—|:;,]+$/g, "")
    .trim();
}

const ACRONYMS = new Set(
  "USA UK EU IP API SMTP IMAP POP3 SMS VPN ID 2FA TDATA JSON PVA OTP KYC ISP HQ VIP PC PS IOS MIX GEO URL".split(" "),
);

/**
 * Teks SEMUA KAPITAL panjang -> Kapital Di Awal Kata. Akronim umum, kata 1-2 huruf
 * (mis. U-S-A), dan kata berangka tetap kapital.
 */
function calmCaps(s: string): string {
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters.length < 8 || letters !== letters.toUpperCase()) return s;
  return s.replace(/[A-Za-z0-9]+/g, (w) =>
    ACRONYMS.has(w) || w.length <= 2 || /\d/.test(w) ? w : w[0] + w.slice(1).toLowerCase(),
  );
}

/**
 * Untuk judul: kalimat SEMUA KAPITAL dirapikan seperti calmCaps, lalu kata tunggal yang
 * berteriak ("GITHUB accounts", "TWITCH | 2023") ikut dirapikan. Akronim & kata berangka tetap.
 */
function calmTitle(s: string): string {
  return calmCaps(s).replace(/\b[A-Z]{4,}\b/g, (w) => (ACRONYMS.has(w) ? w : w[0] + w.slice(1).toLowerCase()));
}

function shorten(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

/** Buang catatan garansi dalam kurung di judul: "Gmail Fresh (Warranty 24h)" → "Gmail Fresh". */
function stripWarrantyNote(s: string): string {
  const out = s
    .replace(/\s*[([{][^)\]}]*[)\]}]/g, (m) => (mentionsWarranty(m) ? "" : m))
    .replace(/\s+/g, " ")
    .trim();
  return out || s;
}

export type PresentedName = { title: string; tags: string[] };

/**
 * Pecah nama supplier menjadi judul singkat + label atribut.
 * "⭐️✅ 𝗧𝗘𝗟𝗘𝗚𝗥𝗔𝗠 USA +1 | CLEAN WORKING ACCOUNTS | ONE OWNER"
 *   → { title: "TELEGRAM USA +1", tags: ["Clean Working Accounts", "One Owner"] }
 */
export function presentName(raw: string): PresentedName {
  const cleaned = cleanText(raw);
  if (!cleaned) return { title: raw.trim().slice(0, MAX_TITLE) || "Produk", tags: [] };

  let parts = cleaned
    .split(SEPARATORS)
    .map((p) => cleanText(p))
    .filter(Boolean);
  // Tanpa pemisah tapi berupa beberapa kalimat: kalimat pertama jadi judul.
  if (parts.length === 1 && cleaned.length > 40) {
    const sentences = cleaned
      .split(/(?<=[a-z0-9)])\.\s+(?=[A-Z])/)
      .map((p) => cleanText(p))
      .filter(Boolean);
    if (sentences.length > 1) parts = sentences;
  }

  const [first, ...rest] = parts;
  const title = shorten(calmTitle(stripWarrantyNote(first!)), MAX_TITLE);
  const seen = new Set([title.toLowerCase()]);
  const tags: string[] = [];
  for (const part of rest) {
    const tag = shorten(calmCaps(part), MAX_TAG);
    const key = tag.toLowerCase();
    if (tag.length < 2 || seen.has(key) || mentionsWarranty(tag)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length === MAX_TAGS) break;
  }
  return { title, tags };
}

/**
 * Nama kategori supplier berformat "Kelompok-Merek" ("Accounts-Instagram",
 * "Proxy Services-Residential Proxies") → bagian mereknya saja. "Others" menjadi
 * "<kelompok> lainnya". Nama tanpa pola itu dikembalikan apa adanya.
 */
export function presentCategory(name: string): string {
  const cleaned = cleanText(name);
  const m = /^([^-]{2,40}?)\s*-\s*(.+)$/.exec(cleaned);
  if (!m) return cleaned;
  const [, group, rest] = m as unknown as [string, string, string];
  if (/^others?$/i.test(rest.trim())) return `${group.trim()} lainnya`;
  return rest.trim();
}

export type StockTone = "ok" | "low" | "out" | "unknown";

/** Label stok untuk pembeli. Angka di atas 999 disamarkan agar tidak berubah-ubah terus. */
export function stockLabel(stock: number | null | undefined): { text: string; tone: StockTone } {
  if (stock === null || stock === undefined) return { text: "Stok tidak diketahui", tone: "unknown" };
  if (stock <= 0) return { text: "Stok habis", tone: "out" };
  if (stock < 20) return { text: `Sisa ${stock}`, tone: "low" };
  if (stock > 999) return { text: "Stok 999+", tone: "ok" };
  return { text: `Stok ${stock}`, tone: "ok" };
}

/**
 * Kebijakan toko: semua produk dijual TANPA garansi, apa pun janji supplier.
 * Klaim garansi/penggantian/refund dari supplier dibuang dari judul, label, dan deskripsi.
 */
export const WARRANTY_CLAIM =
  /\b(?:warrant(?:y|ies|ied)?|garansi|bergaransi|guarantee[ds]?|guaranty|re-?placements?|refund(?:s|able|ed)?|penggantian|ganti\s+(?:baru|akun)|money\s*back)\b/i;

/** True bila teks berisi janji garansi/penggantian. */
export function mentionsWarranty(text: string): boolean {
  return WARRANTY_CLAIM.test(text);
}

/**
 * Judul + poin untuk ditampilkan: poin hasil AI/admin (highlights) bila ada, selain itu
 * label yang dipecah dari nama supplier.
 */
export function presentProduct(p: { name: string; highlights?: string[] | null }): PresentedName {
  const named = presentName(p.name);
  const highlights = p.highlights?.filter((h) => !mentionsWarranty(h));
  return highlights?.length ? { title: named.title, tags: highlights } : named;
}

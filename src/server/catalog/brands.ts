import {
  siApple,
  siAppstore,
  siBadoo,
  siBattledotnet,
  siBluesky,
  siBookingdotcom,
  siCrunchyroll,
  siDazn,
  siDeepseek,
  siDeezer,
  siDigitalocean,
  siDiscord,
  siDuolingo,
  siElevenlabs,
  siEnvato,
  siEpicgames,
  siExpressvpn,
  siFacebook,
  siFiverr,
  siGithub,
  siGmail,
  siGmx,
  siGoogleads,
  siGooglecloud,
  siGoogleplay,
  siHbomax,
  siIcloud,
  siInstagram,
  siItunes,
  siKick,
  siLine,
  siMaildotru,
  siMalwarebytes,
  siMega,
  siNetflix,
  siNordvpn,
  siNotion,
  siNvidia,
  siOdnoklassniki,
  siOnlyfans,
  siPerplexity,
  siPinterest,
  siPlaystation,
  siPrivateinternetaccess,
  siProtonmail,
  siPubg,
  siQuora,
  siReddit,
  siRiotgames,
  siRoblox,
  siSignal,
  siSnapchat,
  siSpotify,
  siSteam,
  siSupercell,
  siTelegram,
  siThreads,
  siTiktok,
  siTinder,
  siTradingview,
  siTripadvisor,
  siTuta,
  siTumblr,
  siTwitch,
  siVercel,
  siVk,
  siWebdotde,
  siWhatsapp,
  siX,
  siYelp,
  siYoutube,
  type SimpleIcon,
} from "simple-icons";

/**
 * Logo merek untuk kartu & halaman produk, dari Simple Icons (ikon merek SVG open-source).
 * Logo dipakai untuk menunjukkan layanan yang terkait produk; merek dagang tetap milik
 * pemiliknya. Merek tanpa ikon memakai ikon kelompok (email, VPN, AI, …) — lihat BrandLogo.
 */

export type Brand = { key: string; name: string; icon: SimpleIcon };

// Urutan penting: pola yang lebih spesifik lebih dulu (mis. "TikTok Ads" sebelum "TikTok").
const BRANDS: Array<[RegExp, SimpleIcon, string?]> = [
  [/\bgoogle ads\b/i, siGoogleads],
  [/\bgoogle cloud\b/i, siGooglecloud],
  [/\bgoogle play\b/i, siGoogleplay],
  [/\bgmail\b/i, siGmail],
  [/\bfacebook\b|\bfb\b/i, siFacebook],
  [/\binstagram\b|\big\b/i, siInstagram],
  [/\bthreads?\b/i, siThreads],
  [/\btelegram\b/i, siTelegram],
  [/\btik ?tok\b/i, siTiktok],
  [/\btwitter\b|\bx\b(?!box)/i, siX, "X (Twitter)"],
  [/\bdiscord\b/i, siDiscord],
  [/\bvkontakte\b|\bvk\b/i, siVk, "VK"],
  [/\bodnoklassniki\b|\bok\.ru\b|\bclassmates\b/i, siOdnoklassniki],
  [/\bapple id\b|\bapple\b/i, siApple, "Apple ID"],
  [/\bicloud\b/i, siIcloud],
  [/\bitunes\b/i, siItunes],
  [/\bapp store\b/i, siAppstore],
  [/\breddit\b/i, siReddit],
  [/\bsnapchat\b/i, siSnapchat],
  [/\bwhats ?app\b/i, siWhatsapp],
  [/\bgithub\b/i, siGithub],
  [/\byoutube\b/i, siYoutube],
  [/\bquora\b/i, siQuora],
  [/\bpinterest\b/i, siPinterest],
  [/\bspotify\b/i, siSpotify],
  [/\bdeezer\b/i, siDeezer],
  [/\bnetflix\b/i, siNetflix],
  [/\bhbo\b/i, siHbomax],
  [/\bcrunchyroll\b/i, siCrunchyroll],
  [/\bdazn\b/i, siDazn],
  [/\btwitch\b/i, siTwitch],
  [/\bkick\b/i, siKick],
  [/\bbluesky\b/i, siBluesky],
  [/\btumblr\b/i, siTumblr],
  [/\bonlyfans\b/i, siOnlyfans],
  [/\bsignal\b/i, siSignal],
  [/\bline\b/i, siLine],
  [/\bmega\b/i, siMega],
  [/\bsteam\b/i, siSteam],
  [/\broblox\b/i, siRoblox],
  [/\bepic games\b/i, siEpicgames],
  [/\bplaystation\b|\bpsn\b/i, siPlaystation],
  [/\briot\b/i, siRiotgames],
  [/\bpubg\b/i, siPubg],
  [/\bblizzard\b|\bbattle\.net\b/i, siBattledotnet],
  [/\bsupercell\b/i, siSupercell],
  [/\bgeforce\b|\bnvidia\b/i, siNvidia],
  [/\bproton\b/i, siProtonmail],
  [/\bgmx\b/i, siGmx],
  [/\bmail\.ru\b/i, siMaildotru],
  [/\bweb\.de\b/i, siWebdotde],
  [/\btuta(nota)?\b/i, siTuta],
  [/\bbadoo\b/i, siBadoo],
  [/\btinder\b/i, siTinder],
  [/\bfiverr\b/i, siFiverr],
  [/\bbooking\b/i, siBookingdotcom],
  [/\btrip ?ad(visor)?\b/i, siTripadvisor],
  [/\byelp\b/i, siYelp],
  [/\bdeepseek\b/i, siDeepseek],
  [/\bperplexity\b/i, siPerplexity],
  [/\beleven ?labs\b/i, siElevenlabs],
  [/\bnord(vpn)?\b/i, siNordvpn],
  [/\bexpress(vpn)?\b/i, siExpressvpn],
  [/\bpia\b|\bprivate internet access\b/i, siPrivateinternetaccess],
  [/\bmalwarebytes\b/i, siMalwarebytes],
  [/\benvato\b/i, siEnvato],
  [/\bnotion\b/i, siNotion],
  [/\bvercel\b/i, siVercel],
  [/\bdigitalocean\b/i, siDigitalocean],
  [/\btradingview\b/i, siTradingview],
  [/\bduolingo\b/i, siDuolingo],
];

function match(text: string): Brand | null {
  for (const [re, icon, name] of BRANDS) {
    if (re.test(text)) return { key: icon.slug, name: name ?? icon.title, icon };
  }
  return null;
}

/**
 * Tebak merek produk. Bagian merek dari kategori supplier ("Accounts-Instagram" →
 * "Instagram") lebih dipercaya daripada judul, karena judul sering menyebut merek lain
 * ("akun Instagram dengan email Gmail").
 */
export function brandFor(categoryName: string | null | undefined, productName?: string | null): Brand | null {
  if (categoryName) {
    const dash = categoryName.lastIndexOf("-");
    const brandPart = dash >= 0 ? categoryName.slice(dash + 1) : categoryName;
    const fromCategory = match(brandPart) ?? match(categoryName);
    if (fromCategory) return fromCategory;
    // Kategori dikenal tapi tanpa ikon merek (mis. "Email-Outlook"): jangan menebak dari judul.
    if (dash >= 0 && !/^others?$/i.test(brandPart.trim())) return null;
  }
  return productName ? match(productName) : null;
}

/** Warna teks/ikon di atas warna merek: putih, kecuali warna merek terlalu terang. */
export function foregroundFor(hex: string): "#FFFFFF" | "#1B2420" {
  const n = Number.parseInt(hex, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Kontras putih ≥ 3:1 (komponen grafis, WCAG 1.4.11).
  return 1.05 / (luminance + 0.05) >= 3 ? "#FFFFFF" : "#1B2420";
}

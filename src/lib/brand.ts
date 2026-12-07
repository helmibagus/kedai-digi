import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Aset logo resmi dari design system "Kedai Digi" (public/brand/*.svg, identik byte-per-byte).
 * Helper ini membaca SVG sebagai data URI untuk dirender ke PNG lewat ImageResponse
 * (email & ikon membutuhkan PNG).
 */
export type BrandAsset =
  | "kedai-digi-logo"
  | "kedai-digi-logo-reverse"
  | "kedai-digi-mark"
  | "kedai-digi-mark-reverse"
  | "kedai-digi-app-icon";

export async function brandSvgDataUri(asset: BrandAsset): Promise<string> {
  const svg = await readFile(path.join(process.cwd(), "public", "brand", `${asset}.svg`));
  return `data:image/svg+xml;base64,${svg.toString("base64")}`;
}

export const BRAND = {
  name: "Kedai Digi",
  tagline: "Kedai produk digital, langsung jadi.",
  taglineEn: "Digital Products, Made Simple.",
  colors: { hijauKedai: "#0F5E4A", kunyit: "#F2A93B", krem: "#FBF7EF", tinta: "#1B2420" },
} as const;

/** URL publik untuk metadata/SEO (server only): NEXT_PUBLIC_APP_URL → URL production Vercel → localhost. */
export function publicSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}

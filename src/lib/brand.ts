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

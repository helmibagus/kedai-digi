import { ImageResponse } from "next/og";
import { brandSvgDataUri } from "@/server/brand";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Ikon home screen iOS dari kedai-digi-app-icon.svg (full-bleed, iOS membulatkan sudut). */
export default async function AppleIcon() {
  const src = await brandSvgDataUri("kedai-digi-app-icon");
  return new ImageResponse(<img src={src} width={180} height={180} alt="" />, size);
}

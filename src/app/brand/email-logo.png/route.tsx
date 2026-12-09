import { ImageResponse } from "next/og";
import { brandSvgDataUri } from "@/server/brand";

/**
 * Logo reverse (putih di atas hijau-kedai) sebagai PNG untuk header email.
 * Dirender 2x (332×64) untuk layar retina; ditampilkan 166×32 di email.
 */
export async function GET() {
  const src = await brandSvgDataUri("kedai-digi-logo-reverse");
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#0F5E4A" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} width={332} height={64} alt="Kedai Digi" />
    </div>,
    {
      width: 332,
      height: 64,
      headers: { "Cache-Control": "public, max-age=86400, immutable" },
    },
  );
}

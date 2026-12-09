/* eslint-disable @next/next/no-img-element -- ImageResponse (satori) hanya menerima <img>, bukan next/image. */
import { ImageResponse } from "next/og";
import { BRAND, brandSvgDataUri } from "@/server/brand";
import { brandFor, foregroundFor } from "@/server/catalog/brands";

export const OG_SIZE = { width: 1200, height: 630 };

/**
 * Gambar Open Graph bermerek (1200×630) untuk berbagi di WhatsApp, Facebook, X, dll.
 * Logo produk (Simple Icons) ditampilkan bila mereknya dikenali.
 */
export async function renderOg(input: {
  title: string;
  eyebrow?: string;
  footer?: string;
  price?: string;
  brand?: { category?: string | null; name?: string | null };
}) {
  const logo = await brandSvgDataUri("kedai-digi-logo-reverse");
  const b = input.brand ? brandFor(input.brand.category, input.brand.name) : null;
  const productIcon = b
    ? `data:image/svg+xml;base64,${Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${foregroundFor(b.icon.hex)}" d="${b.icon.path}"/></svg>`,
      ).toString("base64")}`
    : null;
  const title = input.title.length > 90 ? `${input.title.slice(0, 88)}…` : input.title;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: BRAND.colors.hijauKedai,
        color: BRAND.colors.krem,
        padding: "64px 72px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <img src={logo} width={332} height={64} alt="" />
        {input.eyebrow ? (
          <div
            style={{
              display: "flex",
              background: BRAND.colors.kunyit,
              color: BRAND.colors.tinta,
              borderRadius: 999,
              padding: "10px 24px",
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            {input.eyebrow}
          </div>
        ) : null}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
        {productIcon && b ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 168,
              height: 168,
              borderRadius: 36,
              background: `#${b.icon.hex}`,
              flexShrink: 0,
            }}
          >
            <img src={productIcon} width={96} height={96} alt="" />
          </div>
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1 }}>
          <div style={{ fontSize: title.length > 50 ? 56 : 68, fontWeight: 800, lineHeight: 1.08 }}>
            {title}
          </div>
          {input.price ? (
            <div style={{ fontSize: 44, fontWeight: 700, color: BRAND.colors.kunyit }}>{input.price}</div>
          ) : null}
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 28, opacity: 0.85 }}>{input.footer ?? BRAND.tagline}</div>
    </div>,
    OG_SIZE,
  );
}

import { OG_SIZE, renderOg } from "@/server/seo/og";

export const alt = "Kedai Digi — kedai produk digital, langsung jadi.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderOg({
    title: "Toko produk digital: akun & layanan digital, dikirim otomatis",
    eyebrow: "Harga final",
    footer: "Isi saldo via QRIS · data pesanan terenkripsi · kedai produk digital, langsung jadi.",
  });
}

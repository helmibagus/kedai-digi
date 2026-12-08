import { getPublicProduct } from "@/lib/catalog/queries";
import { presentCategory, presentName } from "@/lib/catalog/present";
import { formatRupiah } from "@/lib/format";
import { OG_SIZE, renderOg } from "@/lib/seo/og";

export const alt = "Produk di Kedai Digi";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getPublicProduct(slug);
  if (!product) return renderOg({ title: "Produk digital di Kedai Digi" });
  return renderOg({
    title: presentName(product.name).title,
    price: formatRupiah(product.sellingPrice),
    eyebrow: product.category ? presentCategory(product.category.name) : "Produk digital",
    footer: "Harga final · pengiriman otomatis · kedaidigi",
    brand: { category: product.category?.name, name: product.name },
  });
}

import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";

// Placeholder sampai konten final tersedia; tidak diindeks agar tidak tampil kosong di mesin pencari.
export const metadata: Metadata = { title: "Produk", robots: { index: false, follow: true } };

export default function Page() {
  return (
    <ComingSoonPage
      title="Produk"
      description="Katalog produk digital sedang disiapkan dan segera tersedia."
    />
  );
}

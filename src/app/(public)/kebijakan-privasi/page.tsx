import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";

// Placeholder sampai konten final tersedia; tidak diindeks agar tidak tampil kosong di mesin pencari.
export const metadata: Metadata = { title: "Kebijakan privasi", robots: { index: false, follow: true } };

export default function Page() {
  return (
    <ComingSoonPage
      title="Kebijakan privasi"
      description="Kebijakan Privasi sedang ditinjau dan akan dipublikasikan sebelum peluncuran."
    />
  );
}

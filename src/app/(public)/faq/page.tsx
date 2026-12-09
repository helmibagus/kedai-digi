import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";

// Placeholder sampai konten final tersedia; tidak diindeks agar tidak tampil kosong di mesin pencari.
export const metadata: Metadata = {
  title: "Pertanyaan yang sering diajukan",
  robots: { index: false, follow: true },
};

export default function Page() {
  return (
    <ComingSoonPage title="Pertanyaan yang sering diajukan" description="Daftar FAQ sedang disiapkan." />
  );
}

import type { Metadata } from "next";
import { ComingSoonPage } from "@/components/coming-soon-page";
import { NoWarrantyNotice } from "@/components/legal/no-warranty-notice";

// Placeholder sampai konten final tersedia; tidak diindeks agar tidak tampil kosong di mesin pencari.
export const metadata: Metadata = { title: "Syarat & ketentuan", robots: { index: false, follow: true } };

export default function Page() {
  return (
    <ComingSoonPage
      title="Syarat & ketentuan"
      description="Dokumen Syarat & Ketentuan sedang ditinjau dan akan dipublikasikan sebelum peluncuran."
    >
      <NoWarrantyNotice />
    </ComingSoonPage>
  );
}

import { ContactDoc } from "@/components/legal/docs/contact";
import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

export function generateMetadata() {
  return legalMetadata("Kontak", "Hubungi Kedai Digi untuk pertanyaan, pesanan, atau keluhan.");
}

export default function Page() {
  return (
    <LegalPage title="Kontak" intro="Hubungi Kedai Digi untuk pertanyaan, pesanan, atau keluhan.">
      {(b) => <ContactDoc b={b} />}
    </LegalPage>
  );
}

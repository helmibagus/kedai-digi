import { AboutDoc } from "@/components/legal/docs/about";
import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

export function generateMetadata() {
  return legalMetadata("Tentang kami", "Toko produk digital dengan saldo QRIS dan pengiriman otomatis.");
}

export default function Page() {
  return (
    <LegalPage
      title="Tentang Kedai Digi"
      intro="Toko produk digital dengan saldo QRIS dan pengiriman otomatis."
    >
      {(b) => <AboutDoc b={b} />}
    </LegalPage>
  );
}

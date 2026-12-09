import { TermsDoc } from "@/components/legal/docs/terms";
import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

export function generateMetadata() {
  return legalMetadata(
    "Syarat & ketentuan",
    "Aturan memakai Kedai Digi: akun, saldo, pembelian, dan produk tanpa garansi.",
  );
}

export default function Page() {
  return (
    <LegalPage
      title="Syarat & Ketentuan"
      intro="Aturan memakai Kedai Digi: akun, saldo, pembelian, dan produk tanpa garansi."
    >
      {(b) => <TermsDoc b={b} />}
    </LegalPage>
  );
}

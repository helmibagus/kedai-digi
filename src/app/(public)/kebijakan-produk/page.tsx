import { ProductDoc } from "@/components/legal/docs/product";
import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

export function generateMetadata() {
  return legalMetadata(
    "Kebijakan produk",
    "Produk yang kami jual, yang tidak kami jual, dan soal merek pihak ketiga.",
  );
}

export default function Page() {
  return (
    <LegalPage
      title="Kebijakan Produk"
      intro="Produk yang kami jual, yang tidak kami jual, dan soal merek pihak ketiga."
    >
      {() => <ProductDoc />}
    </LegalPage>
  );
}

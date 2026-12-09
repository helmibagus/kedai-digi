import { RefundDoc } from "@/components/legal/docs/refund";
import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

export function generateMetadata() {
  return legalMetadata("Kebijakan refund", "Kapan dana dikembalikan ke saldo dan cara mengajukannya.");
}

export default function Page() {
  return (
    <LegalPage title="Kebijakan Refund" intro="Kapan dana dikembalikan ke saldo dan cara mengajukannya.">
      {(b) => <RefundDoc b={b} />}
    </LegalPage>
  );
}

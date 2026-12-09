import { PrivacyDoc } from "@/components/legal/docs/privacy";
import { LegalPage, legalMetadata } from "@/components/legal/legal-page";

export function generateMetadata() {
  return legalMetadata(
    "Kebijakan privasi",
    "Data pribadi yang kami kumpulkan, cara kami menjaganya, dan hak kamu.",
  );
}

export default function Page() {
  return (
    <LegalPage
      title="Kebijakan Privasi"
      intro="Data pribadi yang kami kumpulkan, cara kami menjaganya, dan hak kamu."
    >
      {(b) => <PrivacyDoc b={b} />}
    </LegalPage>
  );
}

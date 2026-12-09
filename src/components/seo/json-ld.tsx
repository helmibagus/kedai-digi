import { serializeLd } from "@/server/seo/json-ld";

/** Sisipkan structured data. Isi sudah di-escape oleh serializeLd. */
export function JsonLd({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeLd(data) }} />;
}

import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { JsonLd } from "@/components/seo/json-ld";
import { listPublishedFaq } from "@/server/content/queries";
import { faqLd } from "@/server/seo/json-ld";

export async function generateMetadata(): Promise<Metadata> {
  // Dibaca saat request: build tidak bergantung pada database.
  await connection();
  const items = await listPublishedFaq();
  return {
    title: "Pertanyaan yang sering diajukan",
    description:
      "Jawaban seputar cara membeli produk digital, isi saldo QRIS, pengiriman otomatis, dan refund di Kedai Digi.",
    alternates: { canonical: "/faq" },
    // Belum ada isi → jangan diindeks agar tidak tampil kosong di mesin pencari.
    robots: items.length ? undefined : { index: false, follow: true },
  };
}

export default function FaqPage() {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
        <Breadcrumbs items={[{ href: "/", label: "Beranda" }, { label: "FAQ" }]} path="/faq" />
        <h1 className="text-h1">Pertanyaan yang sering diajukan</h1>
        <Suspense fallback={<p className="text-body text-muted-foreground">Memuat…</p>}>
          <Faq />
        </Suspense>
      </div>
    </Storefront>
  );
}

async function Faq() {
  await connection();
  const items = await listPublishedFaq();
  if (!items.length) {
    return <p className="text-body text-muted-foreground">Daftar FAQ sedang disiapkan.</p>;
  }
  const groups = [...new Set(items.map((i) => i.group ?? "Lainnya"))];
  return (
    <>
      <JsonLd data={faqLd(items)} />
      {groups.map((g) => (
        <section key={g} className="flex flex-col gap-2" aria-labelledby={`g-${g}`}>
          <h2 id={`g-${g}`} className="text-h3">
            {g}
          </h2>
          <div className="divide-y divide-border rounded-lg border border-border bg-card">
            {items
              .filter((i) => (i.group ?? "Lainnya") === g)
              .map((i) => (
                <details key={i.id} className="group px-4 py-3">
                  <summary className="cursor-pointer list-none text-label marker:hidden">
                    <span className="flex items-start justify-between gap-3">
                      {i.question}
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground transition-transform group-open:rotate-45"
                      >
                        +
                      </span>
                    </span>
                  </summary>
                  <p className="mt-2 whitespace-pre-line text-body text-muted-foreground">{i.answer}</p>
                </details>
              ))}
          </div>
        </section>
      ))}
      <p className="text-body">
        Belum terjawab?{" "}
        <Link href="/dashboard/bantuan/baru" className="underline">
          Buat tiket bantuan
        </Link>
        .
      </p>
    </>
  );
}

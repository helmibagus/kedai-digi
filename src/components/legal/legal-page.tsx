import { FileClock } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getBusiness } from "@/server/legal/business";
import {
  BUSINESS_FIELD_LABELS,
  formatWhatsapp,
  missingBusinessFields,
  type Business,
} from "@/server/legal/business-rules";

/** Nilai identitas usaha; bila belum diisi tampil sebagai penanda yang jelas. */
export function V({ v, label }: { v: string | number | null | undefined; label: string }) {
  if (v === null || v === undefined || v === "") {
    return <span className="rounded bg-warning-surface px-1 text-warning">[{label} belum diisi]</span>;
  }
  return <>{v}</>;
}

export const formatDateId = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${iso}T00:00:00Z`))
    : null;

export const waLink = (wa: string) => `https://wa.me/${wa.replace(/\D/g, "")}`;

/** Blok kontak resmi yang dipakai di beberapa dokumen. */
export function ContactLines({ b }: { b: Business }) {
  return (
    <ul>
      <li>
        Email: {b.email ? <a href={`mailto:${b.email}`}>{b.email}</a> : <V v="" label="Email layanan" />}
      </li>
      <li>
        WhatsApp:{" "}
        {b.whatsapp ? (
          <a href={waLink(b.whatsapp)}>{formatWhatsapp(b.whatsapp)}</a>
        ) : (
          <V v="" label="WhatsApp" />
        )}
      </li>
      <li>
        Jam layanan: <V v={b.hours} label="Jam layanan" />
      </li>
      <li>
        Alamat: <V v={b.address} label="Alamat usaha" />
      </li>
    </ul>
  );
}

/** Metadata halaman legal: tidak diindeks sampai identitas usaha lengkap. */
export async function legalMetadata(title: string, description: string): Promise<Metadata> {
  const complete = missingBusinessFields(await getBusiness()).length === 0;
  return { title, description, robots: complete ? undefined : { index: false, follow: true } };
}

/**
 * Kerangka dokumen legal (PRD §20). Isi dokumen dirender dari identitas usaha di
 * Admin → Pengaturan; selama ada yang kosong, halaman tampil sebagai draf.
 */
export async function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: (b: Business) => ReactNode;
}) {
  const b = await getBusiness();
  const missing = missingBusinessFields(b);
  const effective = formatDateId(b.effectiveDate);
  return (
    <>
      <SiteHeader />
      <main id="konten" className="flex-1">
        <article className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-12">
          <header className="flex flex-col gap-2">
            <h1 className="text-h1 text-balance">{title}</h1>
            {intro ? <p className="text-body-lg text-muted-foreground">{intro}</p> : null}
            <p className="text-caption text-muted-foreground">
              {effective ? `Berlaku sejak ${effective}.` : "Tanggal berlaku belum ditetapkan."}
            </p>
          </header>
          {missing.length ? (
            <p className="flex gap-2 rounded-md bg-warning-surface px-4 py-3 text-label font-normal text-warning">
              <FileClock aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <span>
                Dokumen ini masih draf. Belum diisi: {missing.map((k) => BUSINESS_FIELD_LABELS[k]).join(", ")}
                .
              </span>
            </p>
          ) : null}
          <div className="artikel">{children(b)}</div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}

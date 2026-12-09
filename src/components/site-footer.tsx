import Link from "next/link";
import { Suspense } from "react";
import { CookieSettingsButton } from "@/components/analytics/analytics-consent";
import { Logo } from "@/components/brand/logo";
import { getBusiness } from "@/server/legal/business";
import { formatWhatsapp } from "@/server/legal/business-rules";

const LINKS = [
  { href: "/tentang-kami", label: "Tentang kami" },
  { href: "/kontak", label: "Kontak" },
  { href: "/faq", label: "FAQ" },
  { href: "/blog", label: "Blog" },
  { href: "/syarat-ketentuan", label: "Syarat & ketentuan" },
  { href: "/kebijakan-privasi", label: "Kebijakan privasi" },
  { href: "/kebijakan-refund", label: "Kebijakan refund" },
  { href: "/kebijakan-produk", label: "Kebijakan produk" },
];

/** Tombol pengaturan cookie hanya relevan bila ada cookie analitik (GA4 di production). */
const GA_ENABLED =
  process.env.NEXT_PUBLIC_APP_ENV === "production" && Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);

/** Footer gelap hijau-tua dengan logo reverse (design system §4, §9). */
export function SiteFooter() {
  return (
    <footer className="mt-auto bg-hijau-tua text-putih">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-[1fr_2fr]">
        <div className="flex flex-col gap-3">
          <Logo variant="reverse" height={28} />
          <p className="text-label font-normal text-putih/85">Kedai produk digital, langsung jadi.</p>
        </div>
        <nav aria-label="Tautan footer">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="text-label font-normal text-putih/85 hover:text-putih hover:underline"
                >
                  {l.label}
                </Link>
              </li>
            ))}
            {GA_ENABLED ? (
              <li className="text-label font-normal text-putih/85">
                <CookieSettingsButton />
              </li>
            ) : null}
          </ul>
        </nav>
      </div>
      <div className="border-t border-putih/15">
        {/* Identitas usaha & kontak pengaduan wajib tampil (PRD 6.9, 20); diisi di Admin → Pengaturan. */}
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 text-caption text-putih/75">
          <Suspense fallback={null}>
            <BusinessLine />
          </Suspense>
          <p>© Kedai Digi. Harga yang tampil adalah harga final.</p>
        </div>
      </div>
    </footer>
  );
}

async function BusinessLine() {
  const b = await getBusiness();
  if (!b.legalName) return null;
  const parts = [
    b.legalName,
    b.nib ? `NIB ${b.nib}` : null,
    b.address || null,
    b.email || null,
    b.whatsapp ? `WhatsApp ${formatWhatsapp(b.whatsapp)}` : null,
  ].filter(Boolean);
  return (
    <p>
      {parts.join(" · ")} ·{" "}
      <Link href="/kontak" className="underline hover:text-putih">
        Pengaduan konsumen
      </Link>
    </p>
  );
}

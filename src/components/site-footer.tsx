import Link from "next/link";
import { Logo } from "@/components/brand/logo";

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
          </ul>
        </nav>
      </div>
      <div className="border-t border-putih/15">
        {/* Identitas usaha & kontak pengaduan wajib tampil (PRD 6.9, 20) — diisi setelah badan usaha terdaftar. */}
        <p className="mx-auto max-w-6xl px-4 py-4 text-caption text-putih/75">
          © Kedai Digi. Harga yang tampil adalah harga final.
        </p>
      </div>
    </footer>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** Kerangka halaman autentikasi: latar krem, kartu putih di tengah, mobile-first. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main id="konten" className="motif-piksel flex flex-1 flex-col items-center px-4 py-10 sm:py-16">
      <Link href="/" aria-label="Kedai Digi, ke beranda" className="mb-8 rounded-md">
        <Logo height={36} priority />
      </Link>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}

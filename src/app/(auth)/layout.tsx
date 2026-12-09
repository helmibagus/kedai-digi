import { BadgePercent, QrCode, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

const MANFAAT = [
  { icon: QrCode, title: "Bayar saldo atau QRIS", body: "Scan dari aplikasi bank atau e-wallet apa pun." },
  { icon: Zap, title: "Data akun langsung muncul", body: "Tersimpan terenkripsi di halaman pesananmu." },
  {
    icon: BadgePercent,
    title: "Diskon level sampai 5%",
    body: "Makin sering belanja, makin murah semua produk.",
  },
];

/**
 * Kerangka halaman masuk/daftar. Desktop: panel "tenda" hijau berisi manfaat di kiri, form di
 * kanan. HP: pita hijau dengan logo, kartu form menumpuk di bawahnya.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main
      id="konten"
      className="flex flex-1 flex-col lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
    >
      <aside className="relative overflow-hidden bg-hijau-kedai text-putih">
        <div aria-hidden="true" className="motif-piksel absolute inset-0 opacity-40" />
        <div className="relative mx-auto flex max-w-xl flex-col gap-10 px-6 pb-16 pt-8 lg:h-full lg:justify-between lg:px-12 lg:py-12">
          <Link
            href="/"
            aria-label="Kedai Digi, ke beranda"
            className="w-fit rounded-md focus-visible:outline-2 focus-visible:outline-kunyit"
          >
            <Logo variant="reverse" height={34} priority />
          </Link>

          <div className="hidden flex-col gap-8 lg:flex">
            <h2 className="text-display leading-[1.05] text-balance">Kedai produk digital, langsung jadi.</h2>
            <ul className="flex flex-col gap-5">
              {MANFAAT.map((m) => (
                <li key={m.title} className="flex items-start gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-kunyit text-tinta">
                    <m.icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="flex flex-col">
                    <span className="text-label">{m.title}</span>
                    <span className="text-body text-putih/75">{m.body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="hidden text-caption text-putih/60 lg:block">
            Harga final, tanpa biaya tersembunyi. Saldo hanya untuk belanja di Kedai Digi.
          </p>
        </div>
      </aside>

      <div className="-mt-8 flex flex-1 flex-col items-center px-4 pb-12 lg:mt-0 lg:justify-center lg:px-12 lg:py-12">
        <div className="relative w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}

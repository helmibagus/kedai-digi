import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

/** Header publik: putih dengan logo default (design system §9). */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" aria-label="Kedai Digi, ke beranda" className="rounded-md">
          <Logo height={32} priority />
        </Link>
        <nav aria-label="Navigasi utama" className="flex items-center gap-2">
          <Link
            href="/produk"
            className="hidden rounded-md px-3 py-2 text-label text-foreground hover:bg-secondary sm:inline-flex"
          >
            Produk
          </Link>
          <Link
            href="/produk?urut=terbaru"
            className="hidden rounded-md px-3 py-2 text-label text-foreground hover:bg-secondary md:inline-flex"
          >
            Terbaru
          </Link>
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Masuk</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/register">Daftar</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}

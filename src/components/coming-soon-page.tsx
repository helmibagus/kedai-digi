import { Clock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";

/**
 * Halaman publik yang isinya disiapkan di phase berikutnya (katalog: Phase 2; konten,
 * FAQ, dan halaman legal: Phase 0 & 6–7). Dipasang agar tidak ada link rusak.
 */
export function ComingSoonPage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  /** Ketentuan yang sudah berlaku walau dokumen lengkap belum terbit. */
  children?: ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main id="konten" className="flex flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-16">
          <h1 className="text-h1">{title}</h1>
          <p className="flex items-center gap-2 text-body text-muted-foreground">
            <Clock aria-hidden="true" className="size-5 text-primary" /> {description}
          </p>
          {children}
          <Button asChild variant="outline" className="w-fit">
            <Link href="/">Ke beranda</Link>
          </Button>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

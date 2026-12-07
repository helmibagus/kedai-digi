import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

/** Halaman status (404, 403, 500): pesan jelas + langkah selanjutnya (PRD 18). */
export function StatusPage(props: { code: string; title: string; description: string; action?: ReactNode }) {
  return (
    <main
      id="konten"
      className="motif-piksel flex flex-1 flex-col items-center justify-center gap-6 px-4 py-16 text-center"
    >
      <Link href="/" aria-label="Kedai Digi, ke beranda" className="rounded-md">
        <Logo variant="mark" height={56} />
      </Link>
      <p className="font-mono text-kode text-muted-foreground">{props.code}</p>
      <h1 className="text-h1">{props.title}</h1>
      <p className="max-w-md text-body text-muted-foreground">{props.description}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {props.action}
        <Button asChild variant="outline">
          <Link href="/">Ke beranda</Link>
        </Button>
      </div>
    </main>
  );
}

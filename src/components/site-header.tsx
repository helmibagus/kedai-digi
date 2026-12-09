import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { isStaff } from "@/lib/auth/permissions";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatRupiah } from "@/lib/format";

/**
 * Header publik: putih dengan logo default (design system §9). Bagian akun dirender saat
 * request di dalam Suspense, jadi sisa header tetap statis (PPR).
 */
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
          <Suspense
            fallback={<div aria-hidden="true" className="h-9 w-40 animate-pulse rounded-md bg-muted" />}
          >
            <HeaderAccount />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

async function HeaderAccount() {
  // Sesi dibaca saat request, bukan saat prerender (auth() memakai crypto & cookie).
  await connection();
  const user = await getCurrentUser().catch(() => null);
  if (!user) {
    return (
      <>
        <Button asChild variant="ghost" size="sm">
          <Link href="/login">Masuk</Link>
        </Button>
        <Button asChild size="sm">
          <Link href="/register">Daftar</Link>
        </Button>
      </>
    );
  }
  if (isStaff(user.role)) {
    return (
      <Button asChild size="sm">
        <Link href="/admin">Admin</Link>
      </Button>
    );
  }
  const wallet = await db.wallet
    .findUnique({ where: { userId: user.id }, select: { balance: true } })
    .catch(() => null);
  return (
    <>
      {wallet ? (
        <Link
          href="/dashboard/wallet"
          className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-label tabular-nums hover:bg-secondary/70"
          aria-label={`Saldo ${formatRupiah(wallet.balance)}, lihat wallet`}
        >
          <span className="hidden sm:inline">Saldo</span> {formatRupiah(wallet.balance)}
        </Link>
      ) : null}
      <Button asChild variant="outline" size="sm">
        <Link href="/dashboard">Akun</Link>
      </Button>
    </>
  );
}

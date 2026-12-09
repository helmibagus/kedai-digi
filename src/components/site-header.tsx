import { Plus } from "lucide-react";
import Link from "next/link";
import { getWalletBalance } from "@/server/wallet/queries";
import { connection } from "next/server";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { isStaff } from "@/server/auth/permissions";
import { getCurrentUser } from "@/server/auth/session";
import { formatRupiah } from "@/shared/format";

/**
 * Header publik: "tenda" hijau dengan logo reverse dan tepi bawah bergerigi, sama dengan
 * header akun pembeli supaya toko dan akun terasa satu tempat. Bagian akun dirender saat
 * request di dalam Suspense, jadi sisa header tetap statis (PPR).
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40">
      <div className="bg-hijau-kedai text-putih">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Link
            href="/"
            aria-label="Kedai Digi, ke beranda"
            className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-kunyit"
          >
            <Logo variant="reverse" height={30} priority />
          </Link>
          <nav aria-label="Navigasi utama" className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/produk"
              className="hidden rounded-full px-3 py-2 text-label text-putih/90 transition-colors hover:bg-putih/10 hover:text-putih sm:inline-flex"
            >
              Produk
            </Link>
            <Link
              href="/produk?urut=terbaru"
              className="hidden rounded-full px-3 py-2 text-label text-putih/90 transition-colors hover:bg-putih/10 hover:text-putih md:inline-flex"
            >
              Terbaru
            </Link>
            <Link
              href="/#level"
              className="hidden rounded-full px-3 py-2 text-label text-putih/90 transition-colors hover:bg-putih/10 hover:text-putih lg:inline-flex"
            >
              Level pembeli
            </Link>
            <Suspense
              fallback={
                <div aria-hidden="true" className="h-10 w-40 animate-pulse rounded-full bg-putih/10" />
              }
            >
              <HeaderAccount />
            </Suspense>
          </nav>
        </div>
      </div>
      {/* Menggantung di atas konten (absolut), jadi di atas hero hijau tidak ada celah krem. */}
      <div aria-hidden="true" className="kd-tenda-tepi pointer-events-none absolute inset-x-0 top-full" />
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
        <Link
          href="/login"
          className="inline-flex min-h-10 items-center rounded-full px-3 text-label text-putih transition-colors hover:bg-putih/10"
        >
          Masuk
        </Link>
        <Button asChild size="sm" variant="accent" className="rounded-full px-4">
          <Link href="/register">Daftar</Link>
        </Button>
      </>
    );
  }
  if (isStaff(user.role)) {
    return (
      <Button asChild size="sm" variant="accent" className="rounded-full px-4">
        <Link href="/admin">Admin</Link>
      </Button>
    );
  }
  const wallet = await getWalletBalance(user.id).catch(() => null);
  const name = user.name?.trim() || user.email.split("@")[0]!;
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "?";
  return (
    <>
      {wallet ? (
        <span className="flex items-center rounded-full bg-putih/10 ring-1 ring-putih/15">
          <Link
            href="/dashboard/wallet"
            className="flex min-h-10 items-center gap-1.5 rounded-l-full py-1 pl-3.5 pr-2 transition-colors hover:bg-putih/10"
            aria-label={`Saldo ${formatRupiah(wallet.balance)}, lihat mutasi`}
          >
            <span className="hidden text-caption text-putih/70 sm:inline">Saldo</span>
            <span className="text-label tabular-nums">{formatRupiah(wallet.balance)}</span>
          </Link>
          <Link
            href="/dashboard/deposit"
            aria-label="Isi saldo"
            className="m-1 grid size-8 place-items-center rounded-full bg-kunyit text-tinta transition-transform hover:scale-105 motion-reduce:hover:scale-100"
          >
            <Plus aria-hidden="true" className="size-4" strokeWidth={3} />
          </Link>
        </span>
      ) : null}
      <Link
        href="/dashboard"
        aria-label={`Akun ${name}`}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-krem text-label font-extrabold text-hijau-kedai ring-2 ring-transparent transition-shadow hover:ring-kunyit"
      >
        {initials}
      </Link>
    </>
  );
}

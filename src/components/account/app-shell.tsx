import { LogOut, Store, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { NavLink } from "./nav-link";

type NavItem = { href: string; label: string; icon?: LucideIcon };

/** Kerangka halaman akun pelanggan: header putih + tab navigasi dengan penanda halaman aktif. */
export function AppShell({ nav, children }: { area?: "customer"; nav: NavItem[]; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link href="/dashboard" aria-label="Kedai Digi, ke ringkasan akun" className="rounded-md">
            <Logo height={28} />
          </Link>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm">
              <Link href="/produk">
                <Store aria-hidden="true" /> <span className="hidden sm:inline">Belanja</span>
              </Link>
            </Button>
            <form action={logoutAction}>
              <Button type="submit" variant="ghost" size="sm">
                <LogOut aria-hidden="true" /> <span className="hidden sm:inline">Keluar</span>
              </Button>
            </form>
          </div>
        </div>
        <nav aria-label="Navigasi akun" className="mx-auto max-w-6xl overflow-x-auto px-4">
          <Suspense fallback={<Tabs nav={nav} />}>
            <Tabs nav={nav} active />
          </Suspense>
        </nav>
      </header>
      <main id="konten" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
    </div>
  );
}

/** Tab akun. Tanpa `active` (fallback prerender) tidak membaca URL, jadi tanpa penanda aktif. */
function Tabs({ nav, active }: { nav: NavItem[]; active?: boolean }) {
  return (
    <ul className="flex gap-1">
      {nav.map((item) => {
        const content = (
          <>
            {item.icon ? <item.icon aria-hidden="true" className="size-4" /> : null}
            {item.label}
          </>
        );
        return (
          <li key={item.href} className="shrink-0">
            {active ? (
              <NavLink href={item.href} root="/dashboard" variant="tab">
                {content}
              </NavLink>
            ) : (
              <Link
                href={item.href}
                className="inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 py-2 text-label text-muted-foreground"
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Memuat">
      <div className="h-9 w-64 animate-pulse rounded-md bg-garis" />
      <div className="h-40 animate-pulse rounded-lg bg-card shadow-kartu" />
      <div className="h-40 animate-pulse rounded-lg bg-card shadow-kartu" />
    </div>
  );
}

import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

type NavItem = { href: string; label: string };

/** Kerangka halaman akun (pelanggan & admin): header putih + navigasi samping/atas. */
export function AppShell({
  area,
  nav,
  children,
}: {
  area: "customer" | "admin";
  nav: NavItem[];
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-3">
            <Link
              href={area === "admin" ? "/admin" : "/dashboard"}
              aria-label="Kedai Digi"
              className="rounded-md"
            >
              <Logo height={28} />
            </Link>
            {area === "admin" ? (
              <span className="rounded-sm bg-tinta px-2 py-0.5 text-caption text-putih">Admin</span>
            ) : null}
          </div>
          <form action={logoutAction}>
            <Button type="submit" variant="ghost" size="sm">
              <LogOut aria-hidden="true" /> Keluar
            </Button>
          </form>
        </div>
        <nav aria-label="Navigasi akun" className="mx-auto max-w-6xl overflow-x-auto px-4">
          <ul className="flex gap-1">
            {nav.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex border-b-2 border-transparent px-3 py-2 text-label text-muted-foreground hover:border-primary hover:text-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="konten" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
    </div>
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

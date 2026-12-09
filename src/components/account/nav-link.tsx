"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/shared/utils";

/** Halaman aktif: sama persis untuk akar area (/admin, /dashboard), awalan untuk sisanya. */
export function isActivePath(pathname: string, href: string, root: string) {
  return href === root ? pathname === root : pathname === href || pathname.startsWith(`${href}/`);
}

/** Link navigasi dengan penanda halaman aktif (aria-current) untuk sidebar & tab akun. */
export function NavLink({
  href,
  root,
  variant,
  children,
}: {
  href: string;
  root: string;
  variant: "side" | "tab" | "rail";
  children: ReactNode;
}) {
  const active = isActivePath(usePathname(), href, root);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ring",
        variant === "rail"
          ? "relative flex min-h-9 items-center gap-3 rounded-lg px-3 py-1.5 text-label focus-visible:outline-kunyit"
          : variant === "side"
            ? "flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-label font-medium"
            : "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-label",
        variant === "side" &&
          (active
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-secondary hover:text-foreground"),
        variant === "rail" &&
          (active
            ? "kd-rail-aktif bg-krem font-semibold text-hijau-tua"
            : "text-krem/75 hover:bg-putih/10 hover:text-putih"),
        variant === "tab" &&
          (active
            ? "bg-hijau-kedai text-putih shadow-kartu"
            : "text-muted-foreground hover:bg-secondary hover:text-hijau-kedai"),
      )}
    >
      {children}
    </Link>
  );
}

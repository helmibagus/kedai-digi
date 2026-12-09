import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/shared/utils";

/**
 * Kartu form autentikasi. Di halaman masuk/daftar ada tab untuk berpindah di antara keduanya;
 * halaman lain (lupa/reset password) memakai kartu yang sama tanpa tab.
 */
export function AuthCard({
  active,
  title,
  description,
  children,
}: {
  active?: "login" | "register";
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6 rounded-3xl bg-card p-6 shadow-angkat ring-1 ring-black/5 sm:p-8">
      {active ? (
        <nav
          aria-label="Masuk atau daftar"
          className="grid grid-cols-2 gap-1 rounded-full bg-background p-1 ring-1 ring-border"
        >
          {(
            [
              { key: "login", href: "/login", label: "Masuk" },
              { key: "register", href: "/register", label: "Daftar" },
            ] as const
          ).map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={active === t.key ? "page" : undefined}
              className={cn(
                "flex min-h-10 items-center justify-center rounded-full text-label transition-colors",
                active === t.key
                  ? "bg-hijau-kedai text-putih shadow-kartu"
                  : "text-muted-foreground hover:text-hijau-kedai",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-col gap-1">
        <h1 className="text-h2 leading-tight">{title}</h1>
        {description ? <p className="text-body text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

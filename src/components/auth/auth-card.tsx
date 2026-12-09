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
    <div className="flex flex-col gap-6 rounded-2xl border border-garis bg-card p-6 sm:p-8">
      {active ? (
        <nav aria-label="Masuk atau daftar" className="flex gap-6 border-b border-garis">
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
                "-mb-px border-b-4 pb-2 text-h3 transition-colors",
                active === t.key
                  ? "border-kunyit text-foreground"
                  : "border-transparent text-muted-foreground hover:text-hijau-kedai",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-col gap-1">
        <h1 className={cn("leading-tight", active ? "text-h3" : "text-h2")}>{title}</h1>
        {description ? <p className="text-body text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

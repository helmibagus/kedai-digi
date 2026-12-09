import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/shared/utils";

/**
 * Kepala halaman akun pembeli: ikon dalam "cap" hijau, judul, satu kalimat penjelas, dan
 * aksi utama di kanan. Dipakai semua halaman akun supaya bentuknya konsisten.
 */
export function PageHeader({
  icon: Icon,
  title,
  description,
  actions,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
        <span className="grid size-11 shrink-0 -rotate-6 place-items-center rounded-xl bg-hijau-kedai text-kunyit shadow-kartu sm:size-14 sm:rounded-2xl">
          <Icon aria-hidden="true" className="size-6 sm:size-7" strokeWidth={2.2} />
        </span>
        <div className="min-w-0">
          <h1 className="text-h2 leading-tight sm:text-h1">{title}</h1>
          {description ? (
            <p className="text-caption text-muted-foreground sm:text-body">{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Chip filter dengan jumlah (berbasis query string, jadi tetap jalan tanpa JavaScript). */
export function FilterChips({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; count?: number; active: boolean; tone?: "ok" | "wait" | "bad" }[];
}) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ul className="flex gap-2">
        {items.map((it) => (
          <li key={it.href} className="shrink-0">
            <Link
              href={it.href}
              aria-current={it.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-label transition-colors",
                it.active
                  ? "border-hijau-kedai bg-hijau-kedai text-putih"
                  : "border-border bg-card text-foreground hover:border-primary hover:text-primary",
              )}
            >
              {it.tone ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full",
                    it.tone === "ok" && "bg-hijau-daun",
                    it.tone === "wait" && "bg-kunyit",
                    it.tone === "bad" && "bg-destructive",
                  )}
                />
              ) : null}
              {it.label}
              {it.count !== undefined ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-caption tabular-nums",
                    it.active ? "bg-putih/20" : "bg-secondary text-secondary-foreground",
                  )}
                >
                  {it.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Keadaan kosong: satu kalimat arah + satu aksi. */
export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-garis bg-card/60 px-6 py-12 text-center">
      <p className="text-h3">{title}</p>
      {body ? <p className="max-w-md text-body text-muted-foreground">{body}</p> : null}
      {action}
    </div>
  );
}

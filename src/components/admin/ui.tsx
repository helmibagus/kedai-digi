import { ArrowLeft, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/shared/utils";

/**
 * Perangkat tampilan admin. Semua halaman admin memakai bentuk yang sama: kepala halaman,
 * tab filter, kartu bagian, tabel, dan keadaan kosong, supaya staf tidak perlu belajar ulang
 * tata letak di tiap menu.
 */

/** Kepala halaman: tautan kembali (opsional), judul, satu kalimat penjelas, aksi di kanan. */
export function AdminHeader({
  title,
  description,
  back,
  actions,
  meta,
  mono,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  meta?: ReactNode;
  mono?: boolean;
}) {
  return (
    <header className="flex flex-col gap-3 border-b border-garis pb-5">
      {back ? (
        <Link
          href={back.href}
          className="inline-flex w-fit items-center gap-1.5 rounded-md text-caption font-semibold text-hijau-kedai hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" /> {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 max-w-3xl flex-col gap-1.5">
          <h1
            className={cn(
              "text-h2 leading-tight tracking-tight break-words sm:text-h1",
              mono && "font-mono text-h3 sm:text-h2",
            )}
          >
            {title}
          </h1>
          {description ? <div className="text-body text-muted-foreground">{description}</div> : null}
          {meta ? <div className="flex flex-wrap items-center gap-2 pt-1">{meta}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

export type TabItem = {
  href: string;
  label: string;
  active: boolean;
  count?: number;
  /** Jumlah yang menunggu tindakan diberi warna kunyit. */
  attention?: boolean;
};

/** Tab filter berbasis URL (tetap jalan tanpa JavaScript). */
export function AdminTabs({ label, items }: { label: string; items: TabItem[] }) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ul className="inline-flex min-w-max gap-1 rounded-xl border border-garis bg-card p-1">
        {items.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 text-label whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                t.active
                  ? "bg-hijau-kedai font-semibold text-putih"
                  : "text-muted-foreground hover:bg-krem hover:text-foreground",
              )}
            >
              {t.label}
              {t.count !== undefined ? (
                <span
                  className={cn(
                    "min-w-5 rounded-full px-1.5 text-center text-caption font-semibold tabular-nums",
                    t.attention && t.count > 0
                      ? "bg-kunyit text-tinta"
                      : t.active
                        ? "bg-putih/20 text-putih"
                        : "bg-krem text-muted-foreground",
                  )}
                >
                  {t.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Kartu bagian dengan judul. `aside` = tata letak dua kolom (judul kiri, isi kanan) untuk formulir. */
export function AdminCard({
  title,
  description,
  actions,
  children,
  className,
  id,
  tone,
  flush,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  tone?: "warn" | "bad";
  flush?: boolean;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card",
        tone === "warn" ? "border-kunyit/70" : tone === "bad" ? "border-destructive/40" : "border-garis",
        className,
      )}
    >
      {title ? (
        <div
          className={cn(
            "flex flex-wrap items-start justify-between gap-3 px-5 pt-5",
            flush && "border-b border-garis pb-4",
          )}
        >
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={id} className="text-h3 leading-snug">
              {title}
            </h2>
            {description ? <div className="text-caption text-muted-foreground">{description}</div> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn(flush ? "" : "p-5", title && !flush && "pt-4")}>{children}</div>
    </section>
  );
}

/** Pembungkus tabel: gulir horizontal di layar sempit, gaya `.kd-tabel`. */
export function AdminTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border border-garis bg-card", className)}>{children}</div>
  );
}

/** Keadaan kosong: satu kalimat arah, opsional satu aksi. */
export function AdminEmpty({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-garis bg-card/60 px-6 py-12 text-center">
      <p className="text-label font-semibold">{title}</p>
      {body ? <div className="max-w-md text-caption text-muted-foreground">{body}</div> : null}
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}

/** Pasangan label–nilai untuk panel detail. */
export function DetailList({
  items,
  className,
}: {
  items: Array<[ReactNode, ReactNode] | null | false>;
  className?: string;
}) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-2.5 text-caption sm:grid-cols-[minmax(9rem,auto)_1fr]", className)}>
      {items.filter(Boolean).map((it, i) => {
        const [k, v] = it as [ReactNode, ReactNode];
        return (
          <div key={i} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="min-w-0 font-medium break-words">{v}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Kolom pencarian satu baris (GET), dengan parameter tersembunyi untuk mempertahankan filter. */
export function AdminSearch({
  action,
  label,
  placeholder,
  defaultValue,
  name = "q",
  hidden,
  maxLength = 100,
  children,
}: {
  action: string;
  label: string;
  placeholder?: string;
  defaultValue?: string;
  name?: string;
  hidden?: Record<string, string | undefined>;
  maxLength?: number;
  children?: ReactNode;
}) {
  const id = `cari-${name}`;
  return (
    <form
      action={action}
      role="search"
      className="flex w-full max-w-2xl flex-wrap items-center gap-2 rounded-xl border border-garis bg-card p-1.5 pl-3.5 transition-colors focus-within:border-hijau-kedai"
    >
      {Object.entries(hidden ?? {}).map(([k, v]) =>
        v ? <input key={k} type="hidden" name={k} value={v} /> : null,
      )}
      <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type="search"
        defaultValue={defaultValue}
        maxLength={maxLength}
        placeholder={placeholder ?? label}
        className="min-h-9 min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-muted-foreground/80"
      />
      {children}
      <button
        type="submit"
        className="min-h-9 cursor-pointer rounded-lg bg-hijau-kedai px-4 text-label font-semibold text-putih hover:bg-hijau-tua focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        Cari
      </button>
    </form>
  );
}

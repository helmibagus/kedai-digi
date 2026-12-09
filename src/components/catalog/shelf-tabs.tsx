"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/shared/utils";

export type ShelfTab = {
  key: string;
  label: string;
  /** Tautan "Lihat semua" untuk tab ini. */
  href: string;
  /** Konten panel, dirender di server lalu diteruskan sebagai props. */
  content: ReactNode;
};

/**
 * Rak produk bertab (pola ARIA "tabs" dengan aktivasi otomatis): klik atau panah kiri/kanan,
 * Home/End. Semua panel sudah ada di HTML (bagus untuk SEO & tanpa JS); yang tidak aktif disembunyikan.
 */
export function ShelfTabs({ tabs, title, titleId }: { tabs: ShelfTab[]; title: string; titleId: string }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = tabs[active] ?? tabs[0];

  function onKey(e: KeyboardEvent<HTMLButtonElement>) {
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (active === last ? 0 : active + 1)
      : e.key === "ArrowLeft" ? (active === 0 ? last : active - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    refs.current[next]?.focus();
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id={titleId} className="text-h2">
          {title}
        </h2>
        {current ? (
          <Link
            href={current.href}
            className="inline-flex items-center gap-1 text-label text-primary hover:underline"
          >
            Lihat semua <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
      </div>
      <div
        role="tablist"
        aria-labelledby={titleId}
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0"
      >
        {tabs.map((t, i) => {
          const selected = i === active;
          return (
            <button
              key={t.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${t.key}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${t.key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={onKey}
              className={cn(
                "min-h-11 shrink-0 cursor-pointer rounded-full border px-4 text-label transition-colors duration-200",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                selected
                  ? "border-primary bg-primary text-primary-foreground shadow-kartu"
                  : "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tabs.map((t, i) => (
        <div
          key={t.key}
          role="tabpanel"
          id={`${base}-panel-${t.key}`}
          aria-labelledby={`${base}-tab-${t.key}`}
          hidden={i !== active}
          tabIndex={0}
          className="focus-visible:outline-none"
        >
          {/* key memicu ulang animasi kd-rise kartu saat tab berganti */}
          <div key={i === active ? `on-${t.key}` : t.key}>{t.content}</div>
        </div>
      ))}
    </div>
  );
}

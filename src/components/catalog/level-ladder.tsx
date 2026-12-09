"use client";

import { useState } from "react";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps, levelUnitPrice, type LevelDto } from "@/shared/loyalty";
import { cn } from "@/shared/utils";

/** Warna anak tangga: makin tinggi level, makin pekat hijaunya. */
const SHADES = [
  "bg-hijau-kedai/15 text-hijau-kedai",
  "bg-hijau-kedai/30 text-hijau-kedai",
  "bg-hijau-kedai/55 text-putih",
  "bg-hijau-kedai/80 text-putih",
  "bg-hijau-kedai text-putih",
];

/**
 * Tangga level di beranda: anak tangga menyambung dan makin pekat per level. Pilih satu untuk
 * melihat struk contoh di level itu. Harga contoh tidak memperhitungkan batas modal; di checkout
 * potongan bisa lebih kecil untuk produk bermargin tipis.
 */
export function LevelLadder({
  levels,
  example,
}: {
  levels: LevelDto[];
  example: { name: string; price: string } | null;
}) {
  const [selected, setSelected] = useState(levels[2]?.level ?? levels[0]?.level ?? 1);
  const pick = levels.find((l) => l.level === selected) ?? levels[0]!;
  const list = example ? BigInt(example.price) : null;
  const paid = list !== null ? levelUnitPrice(list, pick.discountBps, 0n) : null;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-end">
      <div
        role="radiogroup"
        aria-label="Pilih level"
        className="flex h-72 items-end gap-1 border-b-4 border-hijau-kedai pt-10"
      >
        {levels.map((l, i) => {
          const on = l.level === pick.level;
          const height = 30 + (70 * (i + 1)) / levels.length;
          return (
            <button
              key={l.level}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setSelected(l.level)}
              onKeyDown={(e) => {
                const d =
                  e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
                if (!d) return;
                e.preventDefault();
                const n = Math.min(levels.length, Math.max(1, pick.level + d));
                setSelected(n);
                (e.currentTarget.parentElement?.children[n - 1] as HTMLElement | undefined)?.focus();
              }}
              tabIndex={on ? 0 : -1}
              style={{ height: `${height}%` }}
              className={cn(
                "relative flex flex-1 cursor-pointer flex-col justify-between rounded-t-xl p-2 text-left transition-[filter] duration-200 hover:brightness-95 sm:p-3",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                SHADES[Math.min(i, SHADES.length - 1)],
              )}
            >
              {on ? (
                <span className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-kunyit px-2.5 py-1 text-caption font-bold text-tinta shadow-kartu after:absolute after:left-1/2 after:top-full after:-translate-x-1/2 after:border-x-[6px] after:border-t-[6px] after:border-x-transparent after:border-t-kunyit after:content-['']">
                  Level {l.level}
                </span>
              ) : null}
              <span className="text-h3 font-extrabold tabular-nums sm:text-h2">
                {formatPercentBps(l.discountBps)}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-caption font-semibold sm:text-label">{l.name}</span>
                <span className="hidden truncate text-caption opacity-80 sm:block">
                  {formatRupiah(BigInt(l.minSpent))}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-4" aria-live="polite">
        <div>
          <p className="text-h3">
            {pick.name}, diskon {formatPercentBps(pick.discountBps)}
          </p>
          <p className="text-body text-muted-foreground">
            Berlaku setelah total belanjamu mencapai{" "}
            <strong className="text-foreground">{formatRupiah(BigInt(pick.minSpent))}</strong>. Potongan otomatis di
            setiap checkout, tanpa kode voucher.
          </p>
        </div>
        {example && list !== null && paid !== null ? (
          <figure className="kd-struk max-w-sm -rotate-1 bg-card px-5 pt-5 shadow-angkat">
            <figcaption className="flex items-baseline justify-between gap-3 border-b border-dashed border-garis pb-2 text-caption text-muted-foreground">
              <span className="font-semibold text-foreground">Kedai Digi</span>
              contoh di level {pick.name}
            </figcaption>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 py-3 text-body">
              <dt className="truncate">{example.name}</dt>
              <dd className="text-right tabular-nums">{formatRupiah(list)}</dd>
              <dt className="text-success">Diskon {formatPercentBps(pick.discountBps)}</dt>
              <dd className="text-right text-success tabular-nums">−{formatRupiah(list - paid)}</dd>
              <dt className="border-t border-dashed border-garis pt-2 text-label">Total</dt>
              <dd className="border-t border-dashed border-garis pt-2 text-right text-h3 text-primary tabular-nums">
                {formatRupiah(paid)}
              </dd>
            </dl>
          </figure>
        ) : null}
      </div>
    </div>
  );
}

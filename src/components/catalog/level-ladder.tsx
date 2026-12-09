"use client";

import { useState } from "react";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps, levelUnitPrice, type LevelDto } from "@/shared/loyalty";
import { cn } from "@/shared/utils";

/**
 * Tangga level di beranda: tiap anak tangga bisa dipilih untuk melihat harga contoh di level
 * itu. Harga contoh tidak memperhitungkan batas modal; di checkout potongan bisa lebih kecil
 * untuk produk bermargin tipis.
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
  const top = levels.at(-1)!;
  const list = example ? BigInt(example.price) : null;
  const paid = list !== null ? levelUnitPrice(list, pick.discountBps, 0n) : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-end">
      <div
        role="radiogroup"
        aria-label="Pilih level"
        className="flex h-60 items-end gap-2 sm:gap-3"
      >
        {levels.map((l, i) => {
          const on = l.level === pick.level;
          const height = 28 + (72 * (i + 1)) / levels.length;
          return (
            <button
              key={l.level}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setSelected(l.level)}
              onKeyDown={(e) => {
                const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
                if (!d) return;
                e.preventDefault();
                const n = Math.min(levels.length, Math.max(1, pick.level + d));
                setSelected(n);
                (e.currentTarget.parentElement?.children[n - 1] as HTMLElement | undefined)?.focus();
              }}
              tabIndex={on ? 0 : -1}
              style={{ height: `${height}%` }}
              className={cn(
                "flex flex-1 cursor-pointer flex-col justify-between rounded-t-lg p-2 text-left transition-colors duration-200 sm:p-3",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                on ? "bg-hijau-kedai text-putih" : "bg-secondary text-secondary-foreground hover:bg-garis",
              )}
            >
              <span className={cn("text-h3 tabular-nums sm:text-h2", on && "text-kunyit")}>
                {formatPercentBps(l.discountBps)}
              </span>
              <span className="flex flex-col">
                <span className="truncate text-label">{l.name}</span>
                <span className={cn("hidden text-caption sm:block", on ? "text-putih/80" : "text-muted-foreground")}>
                  {formatRupiah(BigInt(l.minSpent))}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-4" aria-live="polite">
        <p className="text-body text-muted-foreground">
          Level {pick.level} {pick.name} berlaku setelah total belanjamu mencapai{" "}
          <strong className="text-foreground">{formatRupiah(BigInt(pick.minSpent))}</strong>. Potongannya otomatis
          di setiap checkout, tanpa kode voucher.
        </p>
        {example && list !== null && paid !== null ? (
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-caption text-muted-foreground">Contoh di level ini</p>
            <p className="mt-1 text-label">{example.name}</p>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
              <span className="text-harga text-primary tabular-nums">{formatRupiah(paid)}</span>
              <s className="text-body text-muted-foreground tabular-nums">{formatRupiah(list)}</s>
              <span className="text-caption font-semibold text-success">hemat {formatRupiah(list - paid)}</span>
            </p>
          </div>
        ) : null}
        <p className="text-caption text-muted-foreground">
          Level tertinggi {top.name}: diskon {formatPercentBps(top.discountBps)} mulai total belanja{" "}
          {formatRupiah(BigInt(top.minSpent))}. Total belanja dihitung dari pesanan selesai, dikurangi refund.
        </p>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps, type LevelDto } from "@/shared/loyalty";
import { cn } from "@/shared/utils";

/**
 * Kartu langganan: kartu stempel kertas seperti di warung langganan. Satu cap per level;
 * cap yang sudah didapat tampil miring, dan cap terbaru "dicap" sekali saat halaman dibuka.
 * Ketuk slot mana pun untuk melihat syarat & diskonnya.
 */
export function MemberCard({
  holder,
  spent,
  level,
  levels,
  progress,
  enabled,
  className,
}: {
  holder: string;
  spent: string;
  level: number;
  levels: LevelDto[];
  /** Progres 0–1 menuju level berikutnya. */
  progress: number;
  enabled: boolean;
  className?: string;
}) {
  const [selected, setSelected] = useState(Math.min(level + 1, levels.length) || 1);
  const current = levels.find((l) => l.level === level);
  const next = levels.find((l) => l.level === level + 1);
  const pick = levels.find((l) => l.level === selected) ?? levels[0]!;
  const spentN = BigInt(spent);
  const short = BigInt(pick.minSpent) - spentN;

  return (
    <section
      aria-labelledby="kartu-langganan"
      className={cn(
        "relative flex flex-col gap-5 rounded-xl bg-krem p-5 text-tinta shadow-angkat ring-1 ring-black/5 sm:p-6",
        className,
      )}
    >
      {/* Lubang kartu */}
      <span aria-hidden="true" className="absolute right-5 top-5 size-3 rounded-full bg-hijau-tua/80 ring-2 ring-garis" />

      <header className="pr-8">
        <h2 id="kartu-langganan" className="text-caption text-muted-foreground">
          Kartu langganan milik {holder}
        </h2>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-h1 leading-none text-hijau-kedai">{current ? current.name : "Pembeli baru"}</span>
          {current ? (
            <span className="rounded-full bg-kunyit px-2.5 py-0.5 text-label text-tinta">
              {enabled ? `diskon ${formatPercentBps(current.discountBps)}` : "diskon nonaktif"}
            </span>
          ) : null}
        </p>
        <p className="mt-2 text-body text-muted-foreground">
          Total belanja <strong className="text-foreground tabular-nums">{formatRupiah(spentN)}</strong>
          {next ? (
            <>
              , kurang{" "}
              <strong className="text-foreground tabular-nums">{formatRupiah(BigInt(next.minSpent) - spentN)}</strong>{" "}
              lagi ke {next.name}
            </>
          ) : (
            ", level tertinggi"
          )}
          .
        </p>
      </header>

      {/* Baris cap: [ruas][cap 1][ruas][cap 2]… ruas sebelum cap berikutnya terisi sesuai progres. */}
      <div className="flex items-center" role="group" aria-label="Level pembeli, ketuk untuk melihat syarat">
        {levels.map((l) => {
          const earned = l.level <= level;
          const fill = earned ? 1 : l.level === level + 1 ? progress : 0;
          const isSelected = l.level === selected;
          return (
            <div key={l.level} className="flex flex-1 items-center">
              <span aria-hidden="true" className="relative mx-1 h-1.5 flex-1 overflow-hidden rounded-full bg-garis">
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-hijau-kedai transition-[width] duration-700 ease-out"
                  style={{ width: `${Math.round(fill * 100)}%` }}
                />
              </span>
              <button
                type="button"
                onClick={() => setSelected(l.level)}
                aria-pressed={isSelected}
                aria-label={`Level ${l.level} ${l.name}${earned ? ", sudah didapat" : ""}`}
                className={cn(
                  "relative grid size-12 shrink-0 cursor-pointer place-items-center rounded-full text-h3 font-extrabold transition-[box-shadow,border-color] duration-200 sm:size-14",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  earned
                    ? "bg-kunyit text-tinta shadow-[inset_0_0_0_3px_rgb(0_0_0/0.12)]"
                    : "border-2 border-dashed border-muted-foreground/40 text-muted-foreground hover:border-hijau-kedai hover:text-hijau-kedai",
                  isSelected && "ring-2 ring-hijau-kedai ring-offset-2 ring-offset-krem",
                )}
              >
                <span className={cn(earned && "-rotate-12", earned && l.level === level && "kd-stamp")}>{l.level}</span>
              </button>
            </div>
          );
        })}
      </div>

      <div
        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg border border-garis bg-card px-4 py-3"
        aria-live="polite"
      >
        <p className="text-body">
          <strong>
            Level {pick.level} {pick.name}
          </strong>
          : diskon {formatPercentBps(pick.discountBps)} semua produk, mulai belanja {formatRupiah(BigInt(pick.minSpent))}
        </p>
        <p className={cn("text-label", short <= 0n ? "text-success" : "text-hijau-kedai")}>
          {short <= 0n ? "Sudah kamu dapat" : `Kurang ${formatRupiah(short)}`}
        </p>
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps, type LevelDto } from "@/shared/loyalty";
import { cn } from "@/shared/utils";


/**
 * Kartu langganan: satu cap per level, seperti kartu stempel warung. Cap yang sudah didapat
 * tampil miring; cap terbaru "dicap" sekali saat halaman dibuka. Ketuk slot mana pun untuk
 * melihat syarat & diskonnya.
 */
export function MemberCard({
  holder,
  spent,
  level,
  levels,
  progress,
  enabled,
}: {
  holder: string;
  spent: string;
  level: number;
  levels: LevelDto[];
  /** Progres 0–1 menuju level berikutnya. */
  progress: number;
  enabled: boolean;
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
      className="relative flex flex-col gap-6 overflow-hidden rounded-xl bg-hijau-kedai p-5 text-putih sm:p-6"
    >
      <div aria-hidden="true" className="motif-piksel pointer-events-none absolute inset-0 opacity-60" />

      <header className="relative flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="kartu-langganan" className="text-caption text-putih/75">
            Kartu langganan {holder}
          </h2>
          <p className="mt-1 text-h1 leading-none">{current ? current.name : "Pembeli baru"}</p>
          <p className="mt-2 text-body text-putih/85">
            {current && enabled
              ? `Diskon ${formatPercentBps(current.discountBps)} untuk semua produk`
              : current
                ? "Diskon level sedang dinonaktifkan"
                : `Capai ${formatRupiah(BigInt(levels[0]!.minSpent))} untuk diskon pertama`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-caption text-putih/75">Total belanja</p>
          <p className="text-h3 tabular-nums">{formatRupiah(spentN)}</p>
        </div>
      </header>

      {/* Baris cap: [ruas][cap 1][ruas][cap 2]… ruas sebelum cap berikutnya terisi sesuai progres. */}
      <div className="relative flex items-center" role="group" aria-label="Level pembeli">
        {levels.map((l) => {
          const earned = l.level <= level;
          const fill = earned ? 1 : l.level === level + 1 ? progress : 0;
          const isNewest = l.level === level;
          const isSelected = l.level === selected;
          return (
            <div key={l.level} className="flex flex-1 items-center">
              <span aria-hidden="true" className="relative mx-1 h-1 flex-1 overflow-hidden rounded-full bg-putih/15">
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-kunyit transition-[width] duration-700 ease-out"
                  style={{ width: `${Math.round(fill * 100)}%` }}
                />
              </span>
              <button
                type="button"
                onClick={() => setSelected(l.level)}
                aria-pressed={isSelected}
                aria-label={`Level ${l.level} ${l.name}${earned ? ", sudah didapat" : ""}`}
                className={cn(
                  "relative grid size-12 shrink-0 cursor-pointer place-items-center rounded-full text-label font-extrabold transition-[box-shadow,background-color] duration-200 sm:size-14",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kunyit",
                  earned
                    ? "bg-kunyit text-tinta"
                    : "border-2 border-dashed border-putih/35 text-putih/60 hover:border-putih/70 hover:text-putih",
                  isSelected && "ring-2 ring-putih ring-offset-2 ring-offset-hijau-kedai",
                )}
              >
                <span className={cn(earned && "-rotate-12", earned && isNewest && "kd-stamp")}>{l.level}</span>
              </button>
            </div>
          );
        })}
      </div>

      <div className="relative grid gap-4 rounded-lg bg-hijau-tua/70 p-4 sm:grid-cols-[1fr_auto] sm:items-end" aria-live="polite">
        <div className="min-w-0">
          <p className="text-label">
            Level {pick.level}: {pick.name}
          </p>
          <p className="text-body text-putih/85">
            Diskon {formatPercentBps(pick.discountBps)} semua produk, mulai total belanja{" "}
            {formatRupiah(BigInt(pick.minSpent))}.
          </p>
        </div>
        <p className="text-label text-kunyit sm:text-right">
          {short <= 0n ? "Sudah kamu dapat" : `Kurang ${formatRupiah(short)}`}
        </p>
      </div>

      {next ? (
        <p className="relative text-caption text-putih/75">
          Total belanja dihitung dari pesanan selesai, dikurangi refund. Belanja{" "}
          <strong className="text-putih">{formatRupiah(BigInt(next.minSpent) - spentN)}</strong> lagi untuk
          naik ke {next.name}.
        </p>
      ) : (
        <p className="relative text-caption text-putih/75">Kamu di level tertinggi. Terima kasih sudah langganan.</p>
      )}
    </section>
  );
}

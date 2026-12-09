"use client";

import { QrCode } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";

/**
 * Form isi saldo: pilih nominal cepat atau ketik sendiri, dengan pratinjau saldo yang ikut
 * berubah. Nama field sama dengan sebelumnya (preset / custom) sehingga server action tetap.
 */
export function TopUpForm({
  action,
  presets,
  balance,
  min,
  max,
  suggested,
  disabled,
  limitNote,
}: {
  action: (formData: FormData) => Promise<void>;
  presets: string[];
  balance: string;
  min: string;
  max: string;
  suggested?: string;
  disabled: boolean;
  limitNote: ReactNode;
}) {
  const initialPreset = suggested ? null : (presets[2] ?? presets[0] ?? null);
  const [preset, setPreset] = useState<string | null>(initialPreset);
  const [custom, setCustom] = useState(suggested ?? "");
  const digits = custom.replace(/\D/g, "");
  const amount = digits ? BigInt(digits.slice(0, 12)) : preset ? BigInt(preset) : 0n;
  const tooSmall = amount > 0n && amount < BigInt(min);
  const tooBig = amount > BigInt(max);
  const ok = amount > 0n && !tooSmall && !tooBig;
  const after = BigInt(balance) + amount;

  return (
    <form
      action={action}
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
    >
      <div className="flex flex-col gap-6 rounded-2xl bg-card p-5 shadow-kartu sm:p-6">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-h3">Pilih nominal</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {presets.map((p) => {
              const on = !digits && preset === p;
              return (
                <label
                  key={p}
                  className={cn(
                    "relative flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border-2 px-3 py-2 text-label tabular-nums transition-colors",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                    on
                      ? "border-hijau-kedai bg-hijau-kedai text-putih"
                      : "border-border hover:border-primary/60",
                  )}
                >
                  <input
                    type="radio"
                    name="preset"
                    value={p}
                    checked={on}
                    onChange={() => {
                      setPreset(p);
                      setCustom("");
                    }}
                    className="sr-only"
                  />
                  {formatRupiah(BigInt(p))}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="custom" className="text-label">
            Atau ketik nominal sendiri
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-label text-muted-foreground">
              Rp
            </span>
            <Input
              id="custom"
              name="custom"
              inputMode="numeric"
              placeholder="75000"
              maxLength={12}
              value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, ""))}
              aria-describedby="custom-hint"
              aria-invalid={tooSmall || tooBig || undefined}
              className="pl-10 text-h3 tabular-nums"
            />
          </div>
          <span
            id="custom-hint"
            className={cn("text-caption", tooSmall || tooBig ? "text-destructive" : "text-muted-foreground")}
          >
            {tooSmall
              ? `Minimal ${formatRupiah(BigInt(min))}.`
              : tooBig
                ? `Maksimal ${formatRupiah(BigInt(max))} per transaksi.`
                : limitNote}
          </span>
        </div>

        <Button type="submit" size="lg" disabled={disabled || !ok}>
          <QrCode aria-hidden="true" />{" "}
          {ok ? `Bayar ${formatRupiah(amount)} dengan QRIS` : "Bayar dengan QRIS"}
        </Button>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-6" aria-live="polite">
        <div className="relative overflow-hidden rounded-2xl bg-hijau-kedai p-5 text-putih shadow-kartu">
          <div
            aria-hidden="true"
            className="motif-tenda absolute inset-x-0 top-0 h-3 opacity-25 [--tenda-size:24px]"
          />
          <p className="mt-2 text-caption text-putih/70">Saldo sekarang</p>
          <p className="text-h3 tabular-nums text-putih/90">{formatRupiah(BigInt(balance))}</p>
          <div className="my-3 flex items-center gap-2 text-kunyit">
            <span className="h-px flex-1 bg-putih/20" />
            <span className="text-label tabular-nums">+ {formatRupiah(amount)}</span>
          </div>
          <p className="text-caption text-putih/70">Saldo setelah isi</p>
          <p className="text-display leading-none tabular-nums">{formatRupiah(after)}</p>
        </div>
        <ol className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-kartu">
          {[
            "Klik bayar, kode QRIS muncul dengan nominal pas.",
            "Scan dari aplikasi bank atau e-wallet apa pun.",
            "Saldo masuk otomatis, biasanya dalam 1 menit.",
          ].map((t, i) => (
            <li key={t} className="flex gap-3 text-body">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-kunyit text-caption font-bold text-tinta">
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>
      </aside>
    </form>
  );
}

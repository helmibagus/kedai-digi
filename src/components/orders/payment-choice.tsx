"use client";

import { QrCode, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/shared/utils";

type Method = "saldo" | "qris";

/**
 * Pilihan cara bayar di checkout: saldo atau QRIS langsung. Label tombol mengikuti pilihan
 * supaya jelas apa yang terjadi saat diklik.
 */
export function PaymentChoice({
  total,
  saldo,
  qris,
  defaultMethod,
  children,
}: {
  total: string;
  saldo: { ok: boolean; balance: string; after: string | null; short: string | null; topUpHref: string };
  qris: { ok: boolean; note: string | null };
  defaultMethod: Method;
  /** Isian tersembunyi & persetujuan, dirender di antara pilihan dan tombol. */
  children: ReactNode;
}) {
  const [method, setMethod] = useState<Method>(defaultMethod);
  const chosenOk = method === "saldo" ? saldo.ok : qris.ok;

  return (
    <>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-h3">Cara bayar</legend>
        <Option
          value="saldo"
          checked={method === "saldo"}
          disabled={!saldo.ok}
          onChange={setMethod}
          icon={<Wallet aria-hidden="true" className="size-5" />}
          title="Saldo Kedai Digi"
          aside={saldo.balance}
        >
          {saldo.ok ? (
            <>Langsung diproses. Sisa saldo setelah bayar {saldo.after}.</>
          ) : (
            <>
              Saldo kurang {saldo.short}.{" "}
              <Link href={saldo.topUpHref} className="font-semibold text-primary underline-offset-2 hover:underline">
                Isi saldo dulu
              </Link>{" "}
              atau bayar langsung dengan QRIS.
            </>
          )}
        </Option>
        <Option
          value="qris"
          checked={method === "qris"}
          disabled={!qris.ok}
          onChange={setMethod}
          icon={<QrCode aria-hidden="true" className="size-5" />}
          title="QRIS langsung"
          aside="Tanpa isi saldo"
        >
          {qris.ok
            ? "Scan dari aplikasi bank atau e-wallet apa pun. Pesanan diproses otomatis begitu pembayaran masuk."
            : qris.note}
        </Option>
      </fieldset>
      {children}
      <Button type="submit" size="lg" disabled={!chosenOk}>
        {method === "saldo" ? `Bayar ${total} dengan saldo` : `Buat kode QRIS ${total}`}
      </Button>
    </>
  );
}

function Option({
  value,
  checked,
  disabled,
  onChange,
  icon,
  title,
  aside,
  children,
}: {
  value: Method;
  checked: boolean;
  disabled: boolean;
  onChange: (m: Method) => void;
  icon: ReactNode;
  title: string;
  aside: string;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-lg border-2 p-4 transition-colors",
        checked ? "border-primary bg-secondary/50" : "border-border bg-card hover:border-primary/50",
        disabled && "cursor-not-allowed opacity-70 hover:border-border",
      )}
    >
      <input
        type="radio"
        name="method"
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="mt-1 size-4 shrink-0 accent-[var(--color-primary)]"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-label">
            <span className="text-primary">{icon}</span>
            {title}
          </span>
          <span className="text-caption text-muted-foreground tabular-nums">{aside}</span>
        </span>
        <span className="text-caption text-muted-foreground">{children}</span>
      </span>
    </label>
  );
}

"use client";

import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { looksLikeCredential } from "@/shared/support/rules";

/**
 * Kolom pesan tiket dengan peringatan langsung bila pelanggan menempelkan password,
 * baris akun, atau kode OTP (PRD 6.9). Server tetap menolak pesan semacam itu.
 */
export function MessageField({
  id,
  name = "body",
  label,
  rows = 6,
  placeholder,
  defaultValue,
}: {
  id: string;
  name?: string;
  label: string;
  rows?: number;
  placeholder?: string;
  defaultValue?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  const risky = looksLikeCredential(value);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        required
        minLength={10}
        maxLength={5000}
        rows={rows}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-describedby={`${id}-hint`}
        aria-invalid={risky || undefined}
        className="rounded-md border border-input bg-background px-3 py-2 text-body focus-visible:outline-2 focus-visible:outline-ring"
      />
      {risky ? (
        <p
          id={`${id}-hint`}
          role="alert"
          className="flex gap-2 rounded-md bg-warning-surface px-3 py-2 text-caption text-warning"
        >
          <ShieldAlert aria-hidden="true" className="size-4 shrink-0" />
          Sepertinya ada password, data login, atau kode OTP di pesanmu. Hapus bagian itu; cukup sebut nomor
          pesanan atau email akunnya. Tim Kedai Digi tidak pernah meminta password.
        </p>
      ) : (
        <p id={`${id}-hint`} className="text-caption text-muted-foreground">
          Jangan tulis password atau kode OTP.
        </p>
      )}
    </div>
  );
}

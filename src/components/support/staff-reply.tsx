"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";

/** Form balasan staf: template balasan (canned response) mengisi kolom, bisa diedit dulu. */
export function StaffReply({
  ticketNumber,
  canned,
  action,
}: {
  ticketNumber: string;
  canned: Array<{ id: string; label: string; body: string }>;
  action: (formData: FormData) => Promise<void>;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="ticketNumber" value={ticketNumber} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-caption text-muted-foreground">Template:</span>
        {canned.map((c) => (
          <Button
            key={c.id}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (ref.current) {
                ref.current.value = c.body;
                ref.current.focus();
              }
            }}
          >
            {c.label}
          </Button>
        ))}
      </div>
      <label htmlFor="staff-body" className="sr-only">
        Balasan
      </label>
      <textarea
        ref={ref}
        id="staff-body"
        name="body"
        required
        minLength={2}
        maxLength={5000}
        rows={6}
        className="rounded-md border border-input bg-background px-3 py-2 text-body"
        placeholder="Tulis balasan untuk pelanggan…"
      />
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-body">
          <input type="checkbox" name="internal" className="size-4" /> Catatan internal (tidak terlihat
          pelanggan)
        </label>
        <label className="flex items-center gap-2 text-body">
          Setelah kirim:
          <select
            name="nextStatus"
            defaultValue="WAITING_CUSTOMER"
            className="h-10 rounded-md border border-input bg-background px-2"
          >
            <option value="WAITING_CUSTOMER">Menunggu pelanggan</option>
            <option value="IN_PROGRESS">Tetap diproses</option>
            <option value="RESOLVED">Selesai</option>
          </select>
        </label>
      </div>
      <Button type="submit" className="w-fit">
        Kirim
      </Button>
    </form>
  );
}

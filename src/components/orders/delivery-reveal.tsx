"use client";

import { Check, Copy, Download, Eye, EyeOff, FileArchive } from "lucide-react";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { splitAccount } from "@/shared/orders/account-format";

type Result =
  | { ok: true; accounts: string[]; files: Array<{ id: string; name: string; size: number | null }> }
  | { ok: false; error: string };

/**
 * Data pesanan tersamar sampai pelanggan menekan "Lihat data". Data tidak pernah ada di
 * HTML awal halaman; diambil lewat server action yang mencatat setiap pembukaan.
 */
export function DeliveryReveal({
  itemId,
  hint,
  fileBase,
  reveal,
}: {
  itemId: string;
  hint: string;
  /** URL dasar unduhan file: `${fileBase}/${fileId}`. */
  fileBase: string;
  reveal: (itemId: string) => Promise<Result>;
}) {
  const [data, setData] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      setCopied(null);
    }
  };

  if (!data?.ok) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-border bg-secondary/40 px-4 py-3">
          <span
            className="font-mono text-label tracking-widest text-muted-foreground"
            aria-label={`Data tersembunyi: ${hint}`}
          >
            ••••••••••••
            <span className="ml-2 font-sans tracking-normal">{hint}</span>
          </span>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => start(async () => setData(await reveal(itemId)))}
          >
            <Eye aria-hidden="true" /> {pending ? "Membuka…" : "Lihat data"}
          </Button>
        </div>
        {data && !data.ok ? <Alert variant="warning">{data.error}</Alert> : null}
        <p className="text-caption text-muted-foreground">
          Setiap pembukaan data tercatat demi keamanan akunmu.
        </p>
      </div>
    );
  }

  const all = data.accounts.join("\n");
  return (
    <div className="flex flex-col gap-3">
      {data.accounts.length ? (
        <ol className="flex flex-col gap-2">
          {data.accounts.map((line, i) => {
            const parts = splitAccount(line);
            return (
              <li key={i} className="flex flex-col gap-1.5 rounded-md border border-border bg-background p-3">
                <span className="text-caption text-muted-foreground">Akun {i + 1}</span>
                <div className="flex flex-wrap gap-2">
                  {parts.map((part, j) => (
                    <button
                      key={j}
                      type="button"
                      onClick={() => copy(`${i}-${j}`, part)}
                      className="group inline-flex max-w-full items-center gap-1.5 rounded-sm bg-secondary px-2 py-1 text-left font-mono text-caption hover:bg-secondary/70 focus-visible:outline-2 focus-visible:outline-ring"
                      aria-label={`Salin bagian ${j + 1} akun ${i + 1}`}
                    >
                      <span className="break-all">{part}</span>
                      {copied === `${i}-${j}` ? (
                        <Check aria-hidden="true" className="size-3.5 shrink-0 text-success" />
                      ) : (
                        <Copy
                          aria-hidden="true"
                          className="size-3.5 shrink-0 opacity-60 group-hover:opacity-100"
                        />
                      )}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      {data.files.length ? (
        <ul className="flex flex-col gap-2">
          {data.files.map((f) => (
            <li key={f.id}>
              <a
                href={`${fileBase}/${encodeURIComponent(f.id)}`}
                className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-label hover:bg-secondary"
              >
                <FileArchive aria-hidden="true" className="size-4 text-primary" /> {f.name}
                {f.size ? (
                  <span className="text-caption text-muted-foreground">({Math.ceil(f.size / 1024)} KB)</span>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {data.accounts.length ? (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => copy("all", all)}>
              {copied === "all" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} Salin semua
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const url = URL.createObjectURL(new Blob([all + "\n"], { type: "text/plain" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = `pesanan-${itemId.slice(0, 8)}.txt`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download aria-hidden="true" /> Unduh .txt
            </Button>
          </>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={() => setData(null)}>
          <EyeOff aria-hidden="true" /> Sembunyikan
        </Button>
      </div>
    </div>
  );
}

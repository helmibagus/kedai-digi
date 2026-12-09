"use client";

import { Languages, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { localizeBatchAction } from "@/app/admin/produk/localize-actions";
import { Button } from "@/components/ui/button";

/**
 * Terjemahkan semua produk yang menunggu, batch demi batch (tiap batch ±45 detik di server),
 * dengan progres dan tombol berhenti.
 */
export function LocalizeAllButton({ pending }: { pending: number }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [remaining, setRemaining] = useState(pending);
  const [message, setMessage] = useState<string | null>(null);
  const stopRef = useRef(false);

  async function run() {
    stopRef.current = false;
    setRunning(true);
    setMessage(null);
    let total = done;
    try {
      while (!stopRef.current) {
        const r = await localizeBatchAction();
        if (!r.ok) {
          setMessage(r.message);
          break;
        }
        total += r.done;
        setDone(total);
        setRemaining(r.remaining);
        if (r.stoppedReason) {
          setMessage(r.stoppedReason);
          break;
        }
        if (r.remaining === 0 || (r.done === 0 && r.failed === 0)) break;
      }
      if (stopRef.current) setMessage("Dihentikan. Klik lagi untuk melanjutkan.");
    } catch {
      setMessage("Koneksi terputus. Klik lagi untuk melanjutkan.");
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  const start = remaining + done;
  const pct = start > 0 ? Math.round((done / start) * 100) : 100;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button type="button" variant="outline" onClick={() => (stopRef.current = true)}>
            <Square aria-hidden="true" /> Berhenti setelah batch ini
          </Button>
        ) : (
          <Button type="button" onClick={run} disabled={remaining === 0}>
            <Languages aria-hidden="true" /> {done > 0 ? "Lanjutkan terjemahan" : "Terjemahkan semua"}
          </Button>
        )}
        <span className="text-caption text-muted-foreground" aria-live="polite">
          {running
            ? `Menerjemahkan… ${done} selesai, ${remaining} tersisa (±45 detik per putaran)`
            : remaining === 0
              ? "Semua produk yang bisa dijual sudah dalam Bahasa Indonesia."
              : `${remaining} produk menunggu terjemahan.`}
        </span>
      </div>
      {running || done > 0 ? (
        <div
          className="h-2 w-full max-w-md overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="Progres terjemahan"
        >
          <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {message ? (
        <p className="text-caption text-warning" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}

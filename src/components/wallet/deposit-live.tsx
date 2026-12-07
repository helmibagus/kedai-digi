"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

/** Jam detik bersama untuk semua komponen di halaman (satu interval). */
const clock = {
  listeners: new Set<() => void>(),
  timer: null as ReturnType<typeof setInterval> | null,
  subscribe(cb: () => void) {
    clock.listeners.add(cb);
    clock.timer ??= setInterval(() => clock.listeners.forEach((l) => l()), 1000);
    return () => {
      clock.listeners.delete(cb);
      if (clock.listeners.size === 0 && clock.timer) {
        clearInterval(clock.timer);
        clock.timer = null;
      }
    };
  },
  now: () => Math.floor(Date.now() / 1000),
  server: () => null,
};

function useNowSeconds(): number | null {
  return useSyncExternalStore(clock.subscribe, clock.now, clock.server);
}

/** Sisa waktu bayar "mm:ss"; "--:--" sebelum hidrasi agar tidak ada mismatch. */
export function Countdown({ expiresAt }: { expiresAt: string }) {
  const now = useNowSeconds();
  const end = Math.floor(new Date(expiresAt).getTime() / 1000);
  if (now === null) return <span className="tabular-nums">--:--</span>;
  const left = Math.max(0, end - now);
  const text =
    left >= 3600
      ? `${Math.floor(left / 3600)} jam ${Math.floor((left % 3600) / 60)} menit`
      : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  return (
    <span className="tabular-nums" aria-live="off">
      {left === 0 ? "waktu habis" : text}
    </span>
  );
}

/**
 * Muat ulang data halaman tiap beberapa detik selama pembayaran ditunggu, supaya status
 * berubah sendiri begitu webhook masuk. Berhenti setelah `untilIso`.
 */
export function AutoRefresh({ untilIso, intervalMs = 5000 }: { untilIso: string; intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const until = new Date(untilIso).getTime();
    const tick = () => {
      if (document.visibilityState === "visible" && Date.now() < until) router.refresh();
    };
    const id = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, untilIso, intervalMs]);
  return null;
}

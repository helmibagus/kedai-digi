"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { GoogleAnalytics } from "./google-analytics";

/**
 * Persetujuan cookie analitik (PRD §20). GA4 baru dimuat setelah pengunjung menyetujui;
 * tanpa pilihan atau bila ditolak, tidak ada skrip/cookie analitik sama sekali.
 * Cookie situs yang esensial (sesi login, CSRF) tidak memerlukan persetujuan.
 */
const COOKIE = "kd_consent";
const EVENT = "kd-consent-change";
type Choice = "granted" | "denied" | "unset";

function read(): Choice {
  const m = document.cookie.match(/(?:^|;\s*)kd_consent=(granted|denied)/);
  return (m?.[1] as Choice | undefined) ?? "unset";
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function setAnalyticsConsent(choice: "granted" | "denied" | "unset") {
  const maxAge = choice === "unset" ? 0 : 60 * 60 * 24 * 180;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${choice}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
  window.dispatchEvent(new Event(EVENT));
}

export function AnalyticsConsent({ gaId }: { gaId: string }) {
  // Server & hidrasi pertama: "server" → tidak merender apa pun, jadi tidak ada mismatch.
  const choice = useSyncExternalStore<Choice | "server">(subscribe, read, () => "server");

  if (choice === "granted") return <GoogleAnalytics id={gaId} />;
  if (choice !== "unset") return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Persetujuan cookie"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-xl flex-col gap-3 rounded-lg border border-border bg-card p-4 text-body shadow-lg sm:flex-row sm:items-center"
    >
      <p className="text-caption text-muted-foreground sm:flex-1">
        Kami memakai cookie analitik (Google Analytics) untuk memahami halaman mana yang berguna. Cookie untuk
        login tetap aktif tanpa persetujuan ini.{" "}
        <a href="/kebijakan-privasi" className="text-primary underline-offset-2 hover:underline">
          Kebijakan privasi
        </a>
      </p>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="outline" onClick={() => setAnalyticsConsent("denied")}>
          Tolak
        </Button>
        <Button size="sm" onClick={() => setAnalyticsConsent("granted")}>
          Izinkan
        </Button>
      </div>
    </div>
  );
}

/** Tombol di footer untuk membuka lagi pilihan cookie. */
export function CookieSettingsButton() {
  return (
    <button
      type="button"
      onClick={() => setAnalyticsConsent("unset")}
      className="text-left hover:text-putih hover:underline"
    >
      Pengaturan cookie
    </button>
  );
}

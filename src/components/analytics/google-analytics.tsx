"use client";

import { usePathname, useSearchParams } from "next/navigation";
import Script from "next/script";
import { useEffect } from "react";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** Area yang tidak dilacak: berisi data akun, nomor pesanan, atau halaman staf. */
const PRIVATE = /^\/(admin|dashboard|checkout|verify-email|reset-password)(\/|$)/;

function ensureGtag(id: string) {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js membutuhkan objek `arguments` asli, bukan array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", id, { send_page_view: false });
}

/**
 * Google Analytics 4 (PRD 17), hanya bila NEXT_PUBLIC_GA_MEASUREMENT_ID diisi. Page view dikirim
 * manual per navigasi dan dilewati untuk area privat. Matikan "Page changes based on browser
 * history events" di Enhanced Measurement GA4 agar area privat benar-benar tidak tercatat.
 */
export function GoogleAnalytics({ id }: { id: string }) {
  const pathname = usePathname();
  const search = useSearchParams();

  useEffect(() => {
    ensureGtag(id);
    if (PRIVATE.test(pathname)) return;
    const q = search.toString();
    window.gtag!("event", "page_view", {
      page_path: q ? `${pathname}?${q}` : pathname,
      page_location: window.location.href,
    });
  }, [id, pathname, search]);

  return (
    <Script
      src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`}
      strategy="afterInteractive"
    />
  );
}

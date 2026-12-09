"use client";

import { useEffect } from "react";

/**
 * Event GA4 (PRD §24). Hanya terkirim bila pengunjung sudah menyetujui cookie analitik dan
 * GA4 aktif. Tidak pernah berisi email, nama, atau nomor HP. `once` mencegah event transaksi
 * (purchase, deposit_paid, refund) terkirim dua kali saat halaman dibuka ulang.
 */
export type GaItem = { item_id: string; item_name: string; price?: number; quantity?: number };
export type GaParams = {
  currency?: "IDR";
  value?: number;
  transaction_id?: string;
  payment_type?: string;
  method?: string;
  item_list_name?: string;
  items?: GaItem[];
};

const consented = () => /(?:^|;\s*)kd_consent=granted/.test(document.cookie);

/** Kirim event; menunggu gtag siap (dimuat setelah persetujuan) hingga ±5 detik. */
export function gaEvent(name: string, params: GaParams = {}, once?: string) {
  if (typeof window === "undefined" || !consented()) return;
  const key = once ? `kd_ga:${name}:${once}` : null;
  try {
    if (key && localStorage.getItem(key)) return;
  } catch {
    // localStorage bisa diblokir; lanjut tanpa dedupe.
  }
  let tries = 0;
  const send = () => {
    if (!window.gtag) {
      if (++tries < 25) setTimeout(send, 200);
      return;
    }
    window.gtag("event", name, params);
    try {
      if (key) localStorage.setItem(key, "1");
    } catch {
      // abaikan
    }
  };
  send();
}

export function TrackEvent({ name, params, once }: { name: string; params?: GaParams; once?: string }) {
  const serialized = JSON.stringify(params ?? {});
  useEffect(() => {
    gaEvent(name, JSON.parse(serialized) as GaParams, once);
  }, [name, serialized, once]);
  return null;
}

/** Event "login": server menaruh cookie `kd_ev=login` saat login berhasil; dibaca sekali di sini. */
export function LoginEvent() {
  useEffect(() => {
    if (!/(?:^|;\s*)kd_ev=login/.test(document.cookie)) return;
    document.cookie = "kd_ev=; Max-Age=0; Path=/";
    gaEvent("login", { method: "email" });
  }, []);
  return null;
}

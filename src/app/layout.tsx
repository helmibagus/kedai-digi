import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { AnalyticsConsent } from "@/components/analytics/analytics-consent";
import { LoginEvent } from "@/components/analytics/track-event";
import localFont from "next/font/local";
import { publicSiteUrl } from "@/server/brand";
import "./globals.css";

// Font di-host sendiri (OFL) — tidak memanggil Google Fonts saat build maupun runtime.
const jakarta = localFont({
  src: [
    { path: "./fonts/PlusJakartaSans-latin.woff2", weight: "200 800", style: "normal" },
    { path: "./fonts/PlusJakartaSans-latin-ext.woff2", weight: "200 800", style: "normal" },
  ],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrains = localFont({
  src: [{ path: "./fonts/JetBrainsMono-latin.woff2", weight: "100 800", style: "normal" }],
  variable: "--font-jetbrains",
  display: "swap",
});

const appUrl = publicSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: "Kedai Digi — Kedai produk digital, langsung jadi.",
    template: "%s | Kedai Digi",
  },
  description:
    "Toko dan marketplace produk digital Indonesia: jual akun digital dan layanan digital dengan harga final. Isi saldo via QRIS, pesanan dikirim otomatis.",
  applicationName: "Kedai Digi",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Kedai Digi",
  },
  // Tanpa robots default: halaman mengindeks secara bawaan, dan halaman yang tidak boleh
  // diindeks (404, dashboard, admin, checkout) cukup menambah "noindex" tanpa tag ganda yang bertentangan.
  // Verifikasi Google Search Console lewat tag meta (isi GOOGLE_SITE_VERIFICATION di Vercel).
  ...(process.env.GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
    : {}),
};

/** GA4 hanya di production, bila ID diisi (PRD 17), dan setelah pengunjung setuju (PRD 20). */
const GA_ID =
  process.env.NEXT_PUBLIC_APP_ENV === "production" &&
  /^G-[A-Z0-9]{4,20}$/.test(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "")
    ? process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
    : undefined;

export const viewport: Viewport = {
  themeColor: "#0F5E4A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id-ID" className={`${jakarta.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#konten"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:shadow-angkat"
        >
          Lewati ke konten
        </a>
        {children}
        {GA_ID ? (
          <Suspense fallback={null}>
            <AnalyticsConsent gaId={GA_ID} />
            <LoginEvent />
          </Suspense>
        ) : null}
      </body>
    </html>
  );
}

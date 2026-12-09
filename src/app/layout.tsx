import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { publicSiteUrl } from "@/lib/brand";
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
    "Marketplace produk digital untuk Indonesia: top up, voucher, langganan, dan layanan digital. Bayar pakai QRIS, diproses otomatis.",
  applicationName: "Kedai Digi",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Kedai Digi",
  },
  robots: { index: true, follow: true },
};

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
      </body>
    </html>
  );
}

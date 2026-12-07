"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";

/** Fallback terakhir jika root layout gagal dirender (tanpa CSS aplikasi). */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="id-ID">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#FBF7EF",
          color: "#1B2420",
          fontFamily: "system-ui, sans-serif",
          textAlign: "center",
          padding: 24,
        }}
      >
        <div>
          <h1 style={{ fontSize: 28 }}>Ada gangguan di sistem kami</h1>
          <p style={{ color: "#5B6B64" }}>
            Coba muat ulang halaman beberapa saat lagi.
            {error.digest ? ` Kode: ${error.digest}` : ""}
          </p>
          <Link href="/" style={{ color: "#0F5E4A", fontWeight: 600 }}>
            Ke beranda
          </Link>
        </div>
      </body>
    </html>
  );
}

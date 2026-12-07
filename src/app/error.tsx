"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { StatusPage } from "@/components/status-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <StatusPage
      code={error.digest ? `500 · ${error.digest}` : "500"}
      title="Ada gangguan di sistem kami"
      description="Coba muat ulang halaman. Kalau masih bermasalah, hubungi kami dan sertakan kode di atas."
      action={<Button onClick={() => reset()}>Coba lagi</Button>}
    />
  );
}

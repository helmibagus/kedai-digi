import * as Sentry from "@sentry/nextjs";
import { sharedSentryOptions } from "@/server/observability/sentry-options";

Sentry.init({
  ...sharedSentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN),
  // Session replay tidak diaktifkan: halaman berisi data pengiriman & pembayaran.
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

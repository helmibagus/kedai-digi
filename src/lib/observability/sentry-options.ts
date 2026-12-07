import type { ErrorEvent } from "@sentry/nextjs";
import { redact, redactString } from "./redact";

/**
 * Opsi Sentry bersama untuk server, edge, dan browser.
 * Data sensitif di-scrub (PRD 13): tanpa PII default, header/cookie/body dibuang,
 * extra/context di-redact.
 */
export function sharedSentryOptions(dsn: string | undefined) {
  const environment = process.env.NEXT_PUBLIC_APP_ENV ?? process.env.APP_ENV ?? process.env.NODE_ENV;
  return {
    dsn,
    enabled: Boolean(dsn),
    environment,
    sendDefaultPii: false,
    tracesSampleRate: environment === "production" ? 0.1 : 1.0,
    beforeSend: scrubEvent,
    beforeBreadcrumb(breadcrumb: { message?: string; data?: Record<string, unknown> }) {
      if (breadcrumb.message) breadcrumb.message = redactString(breadcrumb.message);
      if (breadcrumb.data) breadcrumb.data = redact(breadcrumb.data);
      return breadcrumb;
    },
  };
}

export function scrubEvent(event: ErrorEvent): ErrorEvent | null {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.headers) {
      const { "user-agent": ua, referer } = event.request.headers;
      event.request.headers = { ...(ua ? { "user-agent": ua } : {}), ...(referer ? { referer } : {}) };
    }
    if (event.request.query_string && typeof event.request.query_string === "string") {
      event.request.query_string = redactString(event.request.query_string);
    }
    if (event.request.url) event.request.url = redactString(event.request.url);
  }
  if (event.user) {
    // Hanya id; email/IP/username tidak dikirim.
    event.user = event.user.id ? { id: event.user.id } : undefined;
  }
  if (event.extra) event.extra = redact(event.extra);
  if (event.contexts) event.contexts = redact(event.contexts);
  if (event.message) event.message = redactString(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = redactString(ex.value);
  }
  return event;
}

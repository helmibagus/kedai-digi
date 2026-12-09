import "server-only";
import pino, { type Logger } from "pino";
import { redact } from "./redact";

/**
 * Logger JSON terstruktur (PRD 13). Setiap log request/webhook/cron membawa `requestId`.
 * Data sensitif di-redact dua lapis: daftar path pino + fungsi `redact` pada objek.
 *
 * Pakai:
 *   const log = logger.child({ requestId, module: "auth" });
 *   log.info({ userId }, "login berhasil");
 */
export const logger: Logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "debug"),
  base: {
    service: "kedai-digi",
    env: process.env.APP_ENV ?? process.env.NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  messageKey: "message",
  formatters: {
    level: (label) => ({ level: label }),
    log: (obj) => redact(obj),
  },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'req.headers["x-api-key"]',
      "*.password",
      "*.token",
      "*.secret",
    ],
    censor: "[REDACTED]",
  },
});

export function getLogger(bindings: Record<string, unknown>): Logger {
  return logger.child(bindings);
}

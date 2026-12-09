import { z } from "zod";

/**
 * Konvensi API (PRD 22):
 * - Sukses: { "data": ... }
 * - Error:  { "error": { "code", "message", "details" } } dengan HTTP status yang sesuai
 * - Uang: integer rupiah (BigInt diserialisasi sebagai number bila aman, selain itu string)
 * - Waktu: ISO 8601 UTC
 */
export const API_ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INSUFFICIENT_BALANCE: 409,
  PRODUCT_UNAVAILABLE: 409,
  PRICE_CHANGED: 409,
  PAYMENT_EXPIRED: 410,
  IDEMPOTENCY_CONFLICT: 409,
  RATE_LIMITED: 429,
  SUPPLIER_ERROR: 502,
  MAINTENANCE: 503,
  INTERNAL_ERROR: 500,
} as const;

export type ApiErrorCode = keyof typeof API_ERROR_STATUS;

function jsonReplacer(_key: string, value: unknown) {
  if (typeof value === "bigint") {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }
  return value;
}

export function apiData<T>(data: T, init?: ResponseInit): Response {
  return new Response(JSON.stringify({ data }, jsonReplacer), {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
}

export function apiError(code: ApiErrorCode, message: string, details?: unknown): Response {
  return new Response(JSON.stringify({ error: { code, message, details } }, jsonReplacer), {
    status: API_ERROR_STATUS[code],
    headers: { "Content-Type": "application/json" },
  });
}

/** Validasi body dengan Zod strict (field tak dikenal ditolak). */
export function parseBody<S extends z.ZodObject>(schema: S, body: unknown) {
  const result = schema.strict().safeParse(body);
  if (result.success) return { ok: true as const, data: result.data as z.infer<S> };
  return {
    ok: false as const,
    response: apiError("VALIDATION_ERROR", "Input tidak valid", z.flattenError(result.error)),
  };
}

/** Pagination berbasis cursor: ?cursor=&limit= (maksimal 50). */
export const paginationSchema = z.object({
  cursor: z.string().max(128).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

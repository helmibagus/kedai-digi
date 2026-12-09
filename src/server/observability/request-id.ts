import "server-only";
import { headers } from "next/headers";

export const REQUEST_ID_HEADER = "x-request-id";

/**
 * requestId untuk request saat ini. Diset oleh proxy.ts pada setiap request
 * (termasuk webhook & cron), atau dibuat baru jika tidak ada.
 */
export async function getRequestId(): Promise<string> {
  try {
    const h = await headers();
    return h.get(REQUEST_ID_HEADER) ?? crypto.randomUUID();
  } catch {
    return crypto.randomUUID();
  }
}

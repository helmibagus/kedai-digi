import "server-only";
import { revalidateTag, updateTag } from "next/cache";
import { CATALOG_TAG } from "./queries";

/**
 * Refresh cache katalog publik.
 * - `immediate: true` (Server Action admin): data langsung segar untuk request berikutnya.
 * - default (cron/sinkronisasi): stale-while-revalidate, pengunjung tidak menunggu.
 */
export function revalidateCatalog(options: { immediate?: boolean } = {}) {
  if (options.immediate) updateTag(CATALOG_TAG);
  else revalidateTag(CATALOG_TAG, "max");
}

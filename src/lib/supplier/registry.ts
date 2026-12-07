import "server-only";
import { env } from "@/lib/env";
import { MockSupplierAdapter } from "./mock";
import type { SupplierAdapter } from "./types";

/**
 * Adapter supplier yang aktif. Adapter mock HANYA dipakai di development: Preview memakai
 * database production, jadi data contoh tidak boleh ditulis dari sana.
 * Adapter HStockPlus ditambahkan setelah dokumentasi API tersedia.
 */
export function getSupplierAdapter(): SupplierAdapter | null {
  if (env().APP_ENV === "development") return new MockSupplierAdapter();
  return null;
}

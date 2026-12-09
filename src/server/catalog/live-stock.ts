import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getLogger } from "@/server/observability/logger";
import { getSupplierAdapterByCode } from "@/server/supplier/registry";

const log = getLogger({ module: "live-stock" });

export type LiveStock = { stock: number; available: boolean; checkedAt: string };

/**
 * Stok terkini dari supplier untuk halaman produk. Di-cache ±1 menit agar ramai pengunjung
 * tidak berarti ramai request ke supplier. null bila supplier tidak mendukung atau gagal;
 * halaman lalu memakai stok dari sinkron terakhir.
 */
export async function getLiveStock(supplierCode: string, externalId: string): Promise<LiveStock | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  cacheTag(`stock:${supplierCode}:${externalId}`);

  const adapter = getSupplierAdapterByCode(supplierCode);
  if (!adapter?.getStock) return null;
  try {
    const s = await adapter.getStock(externalId);
    return { ...s, checkedAt: new Date().toISOString() };
  } catch (error) {
    log.warn({ err: error, supplier: supplierCode, externalId }, "cek stok realtime gagal");
    return null;
  }
}

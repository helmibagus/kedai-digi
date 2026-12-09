import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/db";
import { parseBusiness, type Business } from "./business-rules";

export const BUSINESS_KEY = "business";
/** Tag cache halaman legal, footer, dan kontak; diperbarui saat admin menyimpan. */
export const BUSINESS_TAG = "business";

/** Baca langsung dari DB (admin). Gagal baca → kosong. */
export async function getBusinessUncached(): Promise<Business> {
  try {
    const row = await db.siteSetting.findUnique({ where: { key: BUSINESS_KEY } });
    return parseBusiness(row?.value);
  } catch {
    return parseBusiness(null);
  }
}

/** Identitas usaha untuk halaman publik (di-cache). */
export async function getBusiness(): Promise<Business> {
  "use cache";
  cacheTag(BUSINESS_TAG);
  cacheLife("hours");
  return getBusinessUncached();
}

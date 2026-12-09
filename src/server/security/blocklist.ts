import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/db";
import { blockedReason, parseBlocklist, type Blocklist } from "./blocklist-rules";

export const BLOCKLIST_KEY = "blocklist";
export const BLOCKLIST_TAG = "blocklist";

export async function getBlocklistUncached(): Promise<Blocklist> {
  try {
    const row = await db.siteSetting.findUnique({ where: { key: BLOCKLIST_KEY } });
    return parseBlocklist(row?.value);
  } catch {
    return parseBlocklist(null);
  }
}

async function getBlocklist(): Promise<Blocklist> {
  "use cache";
  cacheTag(BLOCKLIST_TAG);
  cacheLife("minutes");
  return getBlocklistUncached();
}

/** Diblokir? Dipakai saat registrasi dan login. */
export async function isBlocked(input: { email?: string | null; ip?: string | null }) {
  return blockedReason(await getBlocklist(), input) !== null;
}

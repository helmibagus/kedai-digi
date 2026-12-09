import { z } from "zod";

/** Bagian murni dari kurs otomatis (tanpa database), agar mudah diuji. */

const API = "https://api.frankfurter.dev/v2/rate/USD/IDR";
const MAX_AGE_DAYS = 7;

const rateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  base: z.literal("USD"),
  quote: z.literal("IDR"),
  rate: z.number().positive(),
});

export type FxFetch = { rate: string; date: string; source: string };

/** Ambil kurs dari Frankfurter: BI dulu, lalu kurs gabungan. */
export async function fetchUsdIdr(fetchImpl: typeof fetch = fetch, now = new Date()): Promise<FxFetch> {
  const errors: string[] = [];
  for (const [source, url] of [
    ["frankfurter:BI", `${API}?providers=BI`],
    ["frankfurter", API],
  ] as const) {
    try {
      const res = await fetchImpl(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = rateSchema.parse(await res.json());
      if (data.rate < 5_000 || data.rate > 50_000) throw new Error(`kurs tidak wajar: ${data.rate}`);
      const ageDays = (now.getTime() - Date.parse(`${data.date}T00:00:00Z`)) / 86_400_000;
      if (ageDays > MAX_AGE_DAYS) throw new Error(`data kedaluwarsa (${data.date})`);
      // Simpan dengan 2 desimal (kolom Decimal(18,6)); cukup untuk perhitungan rupiah.
      return { rate: data.rate.toFixed(2), date: data.date, source };
    } catch (error) {
      errors.push(`${source}: ${(error as Error).message}`);
    }
  }
  throw new Error(errors.join("; "));
}

/** Selisih relatif dalam basis poin (desimal string → bigint, tanpa float). */
export function changeBps(previous: string, next: string): bigint {
  const toCents = (v: string) => {
    const [i, f = ""] = v.split(".");
    return BigInt(i!) * 100n + BigInt((f + "00").slice(0, 2));
  };
  const a = toCents(previous);
  const b = toCents(next);
  if (a === 0n) return 0n;
  const diff = b > a ? b - a : a - b;
  return (diff * 10_000n) / a;
}

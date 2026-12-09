import { addDays, todayWib } from "./metrics";

/** Periode laporan dari query string: preset (7/30/bulan-ini/bulan-lalu) atau dari–sampai. */
export type Period = { key: string; label: string; fromDay: string; toDay: string };

export const PERIOD_PRESETS = ["7", "30", "bulan-ini", "bulan-lalu"] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function resolvePeriod(
  input: { periode?: string; dari?: string; sampai?: string },
  now = new Date(),
): Period {
  const today = todayWib(now);
  if (input.dari && input.sampai && DAY.test(input.dari) && DAY.test(input.sampai)) {
    let [from, to] = [input.dari, input.sampai];
    if (from > to) [from, to] = [to, from];
    if (to > today) to = today;
    // Batasi 366 hari agar kueri tetap ringan.
    if (addDays(from, 366) < to) from = addDays(to, -366);
    return { key: "kustom", label: `${from} s.d. ${to}`, fromDay: from, toDay: to };
  }
  const month = today.slice(0, 7);
  switch (input.periode) {
    case "7":
      return { key: "7", label: "7 hari terakhir", fromDay: addDays(today, -6), toDay: today };
    case "bulan-ini":
      return { key: "bulan-ini", label: "Bulan ini", fromDay: `${month}-01`, toDay: today };
    case "bulan-lalu": {
      const lastDay = addDays(`${month}-01`, -1);
      return { key: "bulan-lalu", label: "Bulan lalu", fromDay: `${lastDay.slice(0, 7)}-01`, toDay: lastDay };
    }
    default:
      return { key: "30", label: "30 hari terakhir", fromDay: addDays(today, -29), toDay: today };
  }
}

/** Semua tanggal dalam periode (untuk tabel harian tanpa lubang). */
export function daysIn(p: Period): string[] {
  const out: string[] = [];
  for (let d = p.fromDay; d <= p.toDay && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * Format tampilan sesuai design system Kedai Digi & PRD 18:
 * - Harga: "Rp49.900" (tanpa spasi, titik pemisah ribuan, tanpa ",00").
 * - Tanggal: "7 Des 2026, 10.45 WIB" (Asia/Jakarta), walaupun disimpan UTC.
 */

const rupiahFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export function formatRupiah(amount: bigint | number): string {
  const value = typeof amount === "bigint" ? amount : BigInt(Math.trunc(amount));
  const negative = value < 0n;
  const abs = negative ? -value : value;
  return `${negative ? "-" : ""}Rp${rupiahFormatter.format(abs)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function jakartaParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    day: Number(get("day")),
    month: Number(get("month")),
    year: get("year"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

export function formatDateWib(date: Date): string {
  const p = jakartaParts(date);
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
}

export function formatDateTimeWib(date: Date): string {
  const p = jakartaParts(date);
  return `${p.day} ${MONTHS[p.month - 1]} ${p.year}, ${p.hour}.${p.minute} WIB`;
}

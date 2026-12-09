import { connection } from "next/server";
import { depositsByDay, salesByDay, wibRange } from "@/server/admin/metrics";
import { daysIn, resolvePeriod } from "@/server/admin/periods";
import { can, isRole, requiresTwoFactor } from "@/server/auth/permissions";
import { getCurrentUser } from "@/server/auth/session";

/** Unduhan CSV laporan harian (reports.finance.view). Angka rupiah tanpa format. */
export async function GET(request: Request) {
  await connection();
  const user = await getCurrentUser();
  if (
    !user ||
    !isRole(user.role) ||
    !can(user.role, "reports.finance.view") ||
    (requiresTwoFactor(user.role) && !user.twoFactorEnabled)
  ) {
    return new Response("Tidak diizinkan", { status: 403 });
  }
  const url = new URL(request.url);
  const period = resolvePeriod({
    dari: url.searchParams.get("dari") ?? undefined,
    sampai: url.searchParams.get("sampai") ?? undefined,
    periode: url.searchParams.get("periode") ?? undefined,
  });
  const { from, to } = wibRange(period.fromDay, period.toDay);
  const [sales, deposits] = await Promise.all([salesByDay(from, to), depositsByDay(from, to)]);
  const lines = [
    "tanggal,pesanan,penjualan_kotor,refund,penjualan_bersih,modal,laba_kotor,deposit_jumlah,deposit_nominal",
  ];
  for (const day of daysIn(period)) {
    const r = sales.find((x) => x.day === day);
    const d = deposits.find((x) => x.day === day);
    lines.push(
      [
        day,
        r?.orders ?? 0,
        r?.gross ?? 0n,
        r?.refunded ?? 0n,
        r?.net ?? 0n,
        r?.cost ?? 0n,
        r?.profit ?? 0n,
        d?.count ?? 0,
        d?.amount ?? 0n,
      ].join(","),
    );
  }
  return new Response(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="laporan-kedai-digi-${period.fromDay}-${period.toDay}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

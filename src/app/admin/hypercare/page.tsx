import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { todayWib } from "@/lib/admin/metrics";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { countCustomers, getLaunchSettings } from "@/lib/ops/launch";
import { goNoGo, HYPERCARE_DAYS, hypercareDay } from "@/lib/ops/launch-rules";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Hypercare" };

/**
 * Rutinitas harian soft launch (PRD §25 Phase 9): satu halaman untuk cek pagi, berisi
 * rekonsiliasi, job, antrean uang, error integrasi, dan syarat peluncuran publik.
 */
export default function HypercarePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Hypercare />
    </Suspense>
  );
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

/** Hari WIB (YYYY-MM-DD) dari sebuah waktu. */
const wibDay = (d: Date) => todayWib(d);

async function Hypercare() {
  await requirePermission("reports.finance.view");
  const since24 = hoursAgo(24);
  const launch = await getLaunchSettings();
  const now = new Date();
  const day = hypercareDay(launch.startedAt, now);
  const windowStart = launch.startedAt ? new Date(launch.startedAt) : since24;

  const [
    customers,
    lastReconcile,
    reconcileRuns,
    failedJobs,
    unknownOrders,
    reviewDeposits,
    openTickets,
    pendingRefunds,
    integrationErrors,
    newCustomers,
    orders24,
    deposits24,
  ] = await Promise.all([
    countCustomers(),
    db.jobRun.findFirst({
      where: { job: "wallet-reconcile" },
      orderBy: { startedAt: "desc" },
      select: { status: true, startedAt: true, error: true },
    }),
    db.jobRun.findMany({
      where: { job: "wallet-reconcile", startedAt: { gte: windowStart } },
      select: { status: true, startedAt: true },
    }),
    db.jobRun.findMany({
      where: { status: "FAILED", startedAt: { gte: since24 } },
      orderBy: { startedAt: "desc" },
      take: 5,
      select: { job: true, startedAt: true },
    }),
    db.order.count({
      where: {
        OR: [{ status: "UNKNOWN" }, { status: "PROCESSING", createdAt: { lt: hoursAgo(0.5) } }],
      },
    }),
    db.deposit.count({ where: { reviewFlag: true } }),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
    db.refund.count({ where: { status: "PENDING_APPROVAL" } }),
    db.apiLog.groupBy({
      by: ["service"],
      where: { createdAt: { gte: since24 }, OR: [{ statusCode: { gte: 500 } }, { error: { not: null } }] },
      _count: true,
    }),
    db.user.count({ where: { role: "CUSTOMER", createdAt: { gte: since24 } } }),
    db.order.aggregate({ where: { createdAt: { gte: since24 } }, _count: true, _sum: { totalAmount: true } }),
    db.deposit.aggregate({
      where: { status: "PAID", paidAt: { gte: since24 } },
      _count: true,
      _sum: { amount: true },
    }),
  ]);

  const mismatchDays = new Set(
    reconcileRuns.filter((r) => r.status === "FAILED").map((r) => wibDay(r.startedAt)),
  );
  const decision = goNoGo({
    day,
    reconcileMismatchDays: launch.startedAt ? mismatchDays.size : 0,
    unknownOrdersOpen: unknownOrders,
    reviewDepositsOpen: reviewDeposits,
  });
  const reconcileFresh = lastReconcile ? lastReconcile.startedAt > hoursAgo(26) : false;
  const errorTotal = integrationErrors.reduce((n, g) => n + g._count, 0);

  const checks: Array<{ label: string; value: string; ok: boolean; href: string; detail?: string }> = [
    {
      label: "Rekonsiliasi wallet",
      value: !lastReconcile ? "Belum pernah" : lastReconcile.status === "SUCCEEDED" ? "Selisih 0" : "SELISIH",
      ok: Boolean(lastReconcile && lastReconcile.status === "SUCCEEDED" && reconcileFresh),
      href: "/admin/wallet",
      detail: lastReconcile
        ? `Terakhir ${formatDateTimeWib(lastReconcile.startedAt)}${reconcileFresh ? "" : " (lebih dari 26 jam lalu)"}`
        : "Jalankan dari Admin → Wallet",
    },
    {
      label: "Job gagal (24 jam)",
      value: String(failedJobs.length),
      ok: failedJobs.length === 0,
      href: "/admin/log",
      detail: failedJobs.length ? failedJobs.map((j) => j.job).join(", ") : undefined,
    },
    {
      label: "Pesanan UNKNOWN / macet",
      value: String(unknownOrders),
      ok: unknownOrders === 0,
      href: "/admin/pesanan?filter=attention",
    },
    {
      label: "Deposit perlu review",
      value: String(reviewDeposits),
      ok: reviewDeposits === 0,
      href: "/admin/deposits?filter=review",
    },
    {
      label: "Refund menunggu persetujuan",
      value: String(pendingRefunds),
      ok: pendingRefunds === 0,
      href: "/admin/pesanan?filter=refund",
    },
    { label: "Tiket terbuka", value: String(openTickets), ok: openTickets === 0, href: "/admin/tiket" },
    {
      label: "Error supplier/gateway (24 jam)",
      value: String(errorTotal),
      ok: errorTotal === 0,
      href: "/admin/log",
      detail: integrationErrors.map((g) => `${g.service}: ${g._count}`).join(" · ") || undefined,
    },
  ];

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-h1">Hypercare</h1>
          <Badge variant="outline">{launch.mode === "invite" ? "Soft launch (undangan)" : "Publik"}</Badge>
        </div>
        <p className="text-body text-muted-foreground">
          {day
            ? `Hari ke-${Math.min(day, HYPERCARE_DAYS)} dari ${HYPERCARE_DAYS}.`
            : "Hypercare belum dimulai. Mulai dari Admin → Pengaturan → Soft launch."}{" "}
          Pelanggan {customers}
          {launch.mode === "invite" ? ` dari kuota ${launch.maxCustomers}` : ""}.
        </p>
      </div>

      {decision.ready ? (
        <Alert variant="success">
          Syarat otomatis peluncuran publik terpenuhi. Pastikan juga tidak ada insiden kritis di catatan
          post-mortem, lalu ubah pendaftaran ke &quot;Terbuka untuk umum&quot; di Pengaturan.
        </Alert>
      ) : (
        <Alert variant="warning">
          <p className="font-semibold">Belum siap peluncuran publik</p>
          <ul className="list-disc pl-5">
            {decision.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </Alert>
      )}

      <section aria-labelledby="cek" className="flex flex-col gap-3">
        <h2 id="cek" className="text-h3">
          Cek harian
        </h2>
        <ul className="flex flex-col gap-2">
          {checks.map((c) => (
            <li key={c.label}>
              <Link
                href={c.href}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 hover:bg-secondary/50",
                  c.ok ? "border-border" : "border-warning/60",
                )}
              >
                <span className="flex flex-col">
                  <span className="text-body">{c.label}</span>
                  {c.detail ? <span className="text-caption text-muted-foreground">{c.detail}</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  <span className={cn("text-h3 tabular-nums", c.ok ? "text-success" : "text-warning")}>
                    {c.value}
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="aktivitas" className="flex flex-col gap-3">
        <h2 id="aktivitas" className="text-h3">
          24 jam terakhir
        </h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          <Stat label="Pelanggan baru" value={String(newCustomers)} />
          <Stat
            label="Pesanan"
            value={String(orders24._count)}
            hint={formatRupiah(orders24._sum.totalAmount ?? 0n)}
          />
          <Stat
            label="Deposit masuk"
            value={String(deposits24._count)}
            hint={formatRupiah(deposits24._sum.amount ?? 0n)}
          />
        </dl>
      </section>

      <p className="text-caption text-muted-foreground">
        Rutinitas lengkap dan runbook insiden: <code>docs/ops/hypercare.md</code> dan{" "}
        <code>docs/ops/runbook-insiden.md</code> di repo.
      </p>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="text-h3 tabular-nums">{value}</dd>
      {hint ? <dd className="text-caption text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

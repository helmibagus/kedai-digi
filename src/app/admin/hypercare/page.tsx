import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { getHypercareSnapshot } from "@/server/ops/hypercare";
import { HYPERCARE_DAYS } from "@/server/ops/launch-rules";
import { cn } from "@/shared/utils";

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

async function Hypercare() {
  await requirePermission("reports.finance.view");
  const {
    launch,
    day,
    decision,
    customers,
    lastReconcile,
    reconcileFresh,
    failedJobs,
    unknownOrders,
    reviewDeposits,
    openTickets,
    pendingRefunds,
    integrationErrors,
    newCustomers,
    orders24,
    deposits24,
  } = await getHypercareSnapshot();
  const errorTotal = integrationErrors.reduce((n, g) => n + g.count, 0);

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
      detail: integrationErrors.map((g) => `${g.service}: ${g.count}`).join(" · ") || undefined,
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
          <Stat label="Pesanan" value={String(orders24.count)} hint={formatRupiah(orders24.amount)} />
          <Stat
            label="Deposit masuk"
            value={String(deposits24.count)}
            hint={formatRupiah(deposits24.amount)}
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

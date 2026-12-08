import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Prisma } from "@/generated/prisma/client";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTimeWib } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Log" };

const TABS = { audit: "Audit log", api: "API log", job: "Job", email: "Email" } as const;
type Tab = keyof typeof TABS;
const SIZE = 100;

export default function LogPage({ searchParams }: PageProps<"/admin/log">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Logs searchParams={searchParams} />
    </Suspense>
  );
}

async function Logs({ searchParams }: Pick<PageProps<"/admin/log">, "searchParams">) {
  await requirePermission("logs.view");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const tab: Tab = (Object.keys(TABS) as Tab[]).includes(one(sp.tab) as Tab) ? (one(sp.tab) as Tab) : "audit";
  const q = one(sp.q)?.trim().slice(0, 100) ?? "";
  const errorsOnly = one(sp.galat) === "1";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Log</h1>
        <p className="text-body text-muted-foreground">
          {SIZE} entri terbaru. Data akun pelanggan tidak pernah dicatat di log.
        </p>
      </div>
      <nav aria-label="Jenis log" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-1 border-b border-border">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <li key={t}>
              <Link
                href={`/admin/log?tab=${t}`}
                aria-current={tab === t ? "page" : undefined}
                className={cn(
                  "inline-flex whitespace-nowrap border-b-2 px-3 py-2 text-label",
                  tab === t
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {TABS[t]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <form action="/admin/log" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="flex min-w-64 flex-1 flex-col gap-1 text-caption text-muted-foreground">
          {tab === "audit"
            ? "Filter aksi (mis. wallet., order.)"
            : tab === "api"
              ? "Filter layanan (hstockplus, qrisgate)"
              : tab === "job"
                ? "Filter nama job"
                : "Filter template"}
          <Input name="q" defaultValue={q} maxLength={100} />
        </label>
        {tab !== "audit" ? (
          <label className="flex min-h-10 items-center gap-2 text-body">
            <input type="checkbox" name="galat" value="1" defaultChecked={errorsOnly} className="size-4" />{" "}
            Hanya galat
          </label>
        ) : null}
        <Button type="submit" variant="outline">
          Terapkan
        </Button>
      </form>
      {tab === "audit" ? (
        <AuditTable q={q} />
      ) : tab === "api" ? (
        <ApiTable q={q} errorsOnly={errorsOnly} />
      ) : tab === "job" ? (
        <JobTable q={q} errorsOnly={errorsOnly} />
      ) : (
        <EmailTable q={q} errorsOnly={errorsOnly} />
      )}
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full text-left text-caption">
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border align-top">{children}</tbody>
      </table>
    </div>
  );
}

const json = (v: unknown) => (v === null || v === undefined ? "" : JSON.stringify(v).slice(0, 300));

async function AuditTable({ q }: { q: string }) {
  const where: Prisma.AuditLogWhereInput = q ? { action: { startsWith: q } } : {};
  const rows = await db.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: SIZE,
    include: { actor: { select: { email: true } } },
  });
  return (
    <Table head={["Waktu", "Aktor", "Aksi", "Entitas", "Alasan", "Perubahan"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(r.createdAt)}</td>
          <td className="px-3 py-2">{r.actor?.email ?? "sistem"}</td>
          <td className="px-3 py-2 font-mono">{r.action}</td>
          <td className="px-3 py-2 font-mono break-all">
            {r.entityType}
            {r.entityId ? `:${r.entityId.slice(0, 12)}` : ""}
          </td>
          <td className="px-3 py-2">{r.reason ?? ""}</td>
          <td className="max-w-md px-3 py-2 font-mono break-all text-muted-foreground">
            {r.before ? `${json(r.before)} → ` : ""}
            {json(r.after)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

async function ApiTable({ q, errorsOnly }: { q: string; errorsOnly: boolean }) {
  const where: Prisma.ApiLogWhereInput = {
    ...(q ? { service: q.toLowerCase() } : {}),
    ...(errorsOnly ? { error: { not: null } } : {}),
  };
  const rows = await db.apiLog.findMany({ where, orderBy: { createdAt: "desc" }, take: SIZE });
  return (
    <Table head={["Waktu", "Layanan", "Aksi", "Status", "Durasi", "Galat / ringkasan"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(r.createdAt)}</td>
          <td className="px-3 py-2">{r.service}</td>
          <td className="px-3 py-2 font-mono">{r.action}</td>
          <td className="px-3 py-2">
            {r.error ? <Pill tone="bad">{r.statusCode ?? "galat"}</Pill> : (r.statusCode ?? "")}
          </td>
          <td className="whitespace-nowrap px-3 py-2 tabular-nums">
            {r.durationMs !== null ? `${r.durationMs} ms` : ""}
          </td>
          <td className="max-w-md px-3 py-2 font-mono break-all text-muted-foreground">
            {r.error ?? json(r.responseBody)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

async function JobTable({ q, errorsOnly }: { q: string; errorsOnly: boolean }) {
  const rows = await db.jobRun.findMany({
    where: { ...(q ? { job: q } : {}), ...(errorsOnly ? { status: "FAILED" } : {}) },
    orderBy: { startedAt: "desc" },
    take: SIZE,
  });
  return (
    <Table head={["Mulai", "Job", "Status", "Durasi", "Item", "Galat"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(r.startedAt)}</td>
          <td className="px-3 py-2 font-mono">{r.job}</td>
          <td className="px-3 py-2">
            {r.status === "FAILED" ? (
              <Pill tone="bad">Gagal</Pill>
            ) : r.status === "SUCCEEDED" ? (
              <Pill>Berhasil</Pill>
            ) : (
              <Pill tone="muted">{r.status}</Pill>
            )}
          </td>
          <td className="whitespace-nowrap px-3 py-2 tabular-nums">
            {r.finishedAt
              ? `${((r.finishedAt.getTime() - r.startedAt.getTime()) / 1000).toFixed(1)} dtk`
              : "—"}
          </td>
          <td className="px-3 py-2 tabular-nums">{r.itemCount ?? ""}</td>
          <td className="px-3 py-2 text-muted-foreground">{r.error ?? ""}</td>
        </tr>
      ))}
    </Table>
  );
}

async function EmailTable({ q, errorsOnly }: { q: string; errorsOnly: boolean }) {
  const rows = await db.emailLog.findMany({
    where: { ...(q ? { template: q } : {}), ...(errorsOnly ? { status: "FAILED" } : {}) },
    orderBy: { createdAt: "desc" },
    take: SIZE,
  });
  return (
    <Table head={["Waktu", "Penerima", "Template", "Subjek", "Status"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(r.createdAt)}</td>
          <td className="px-3 py-2 break-all">{r.to}</td>
          <td className="px-3 py-2 font-mono">{r.template}</td>
          <td className="px-3 py-2">{r.subject}</td>
          <td className="px-3 py-2">
            {r.status === "FAILED" ? <Pill tone="bad">Gagal</Pill> : <Pill tone="muted">{r.status}</Pill>}
          </td>
        </tr>
      ))}
    </Table>
  );
}

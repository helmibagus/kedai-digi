import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { AdminHeader, AdminSearch, AdminTabs } from "@/components/admin/ui";
import { requirePermission } from "@/server/auth/session";
import {
  listApiLogs,
  listAuditLogs,
  listEmailLogs,
  listJobRuns,
  LOG_PAGE_SIZE,
} from "@/server/observability/logs";
import { formatDateTimeWib } from "@/shared/format";

export const metadata: Metadata = { title: "Log" };

const TABS = { audit: "Audit log", api: "API log", job: "Job", email: "Email" } as const;
type Tab = keyof typeof TABS;
const SIZE = LOG_PAGE_SIZE;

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
      <AdminHeader
        title="Log"
        description={`${SIZE} entri terbaru. Data akun pelanggan tidak pernah dicatat di log.`}
      />
      <div className="flex flex-col gap-3">
        <AdminTabs
          label="Jenis log"
          items={(Object.keys(TABS) as Tab[]).map((t) => ({
            href: `/admin/log?tab=${t}`,
            label: TABS[t],
            active: tab === t,
          }))}
        />
        <AdminSearch
          action="/admin/log"
          label={
            tab === "audit"
              ? "Filter aksi (mis. wallet., order.)"
              : tab === "api"
                ? "Filter layanan (hstockplus, qrisgate)"
                : tab === "job"
                  ? "Filter nama job"
                  : "Filter template"
          }
          defaultValue={q}
          hidden={{ tab }}
        >
          {tab !== "audit" ? (
            <label className="flex min-h-9 items-center gap-2 rounded-lg bg-krem px-3 text-caption font-medium">
              <input
                type="checkbox"
                name="galat"
                value="1"
                defaultChecked={errorsOnly}
                className="size-4 accent-primary"
              />
              Hanya galat
            </label>
          ) : null}
        </AdminSearch>
      </div>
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
    <div className="overflow-x-auto rounded-xl border border-garis bg-card">
      <table className="kd-tabel">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="align-top [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

const json = (v: unknown) => (v === null || v === undefined ? "" : JSON.stringify(v).slice(0, 300));

async function AuditTable({ q }: { q: string }) {
  const rows = await listAuditLogs({ q });
  return (
    <Table head={["Waktu", "Aktor", "Aksi", "Entitas", "Alasan", "Perubahan"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(r.createdAt)}</td>
          <td className="px-3 py-2 whitespace-nowrap">{r.actor?.email ?? "sistem"}</td>
          <td className="px-3 py-2">
            <span className="rounded-md bg-krem px-1.5 py-0.5 font-mono text-caption">{r.action}</span>
          </td>
          <td className="px-3 py-2 font-mono break-all">
            {r.entityType}
            {r.entityId ? `:${r.entityId.slice(0, 12)}` : ""}
          </td>
          <td className="px-3 py-2">{r.reason ?? ""}</td>
          <td className="max-w-md px-3 py-2 font-mono text-[0.75rem] break-all text-muted-foreground">
            {r.before ? `${json(r.before)} → ` : ""}
            {json(r.after)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

async function ApiTable({ q, errorsOnly }: { q: string; errorsOnly: boolean }) {
  const rows = await listApiLogs({ q, errorsOnly });
  return (
    <Table head={["Waktu", "Layanan", "Aksi", "Status", "Durasi", "Galat / ringkasan"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(r.createdAt)}</td>
          <td className="px-3 py-2">{r.service}</td>
          <td className="px-3 py-2">
            <span className="rounded-md bg-krem px-1.5 py-0.5 font-mono text-caption">{r.action}</span>
          </td>
          <td className="px-3 py-2">
            {r.error ? (
              <Pill tone="bad">{r.statusCode ?? "galat"}</Pill>
            ) : r.statusCode ? (
              <Pill tone="ok">{r.statusCode}</Pill>
            ) : (
              ""
            )}
          </td>
          <td className="whitespace-nowrap px-3 py-2 tabular-nums">
            {r.durationMs !== null ? `${r.durationMs} ms` : ""}
          </td>
          <td className="max-w-md px-3 py-2 font-mono text-[0.75rem] break-all text-muted-foreground">
            {r.error ?? json(r.responseBody)}
          </td>
        </tr>
      ))}
    </Table>
  );
}

async function JobTable({ q, errorsOnly }: { q: string; errorsOnly: boolean }) {
  const rows = await listJobRuns({ q, errorsOnly });
  return (
    <Table head={["Mulai", "Job", "Status", "Durasi", "Item", "Galat"]}>
      {rows.map((r) => (
        <tr key={r.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDateTimeWib(r.startedAt)}</td>
          <td className="px-3 py-2">
            <span className="rounded-md bg-krem px-1.5 py-0.5 font-mono text-caption">{r.job}</span>
          </td>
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
  const rows = await listEmailLogs({ q, errorsOnly });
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

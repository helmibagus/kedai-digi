import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { Pagination } from "@/components/catalog/pagination";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";
import { DEPOSIT_STATUS } from "@/server/wallet/labels";
import { DEPOSIT_FILTERS, listAdminDeposits, type DepositFilter } from "@/server/wallet/queries";
import { MANUAL_CREDIT_STATUSES } from "@/server/wallet/operations";
import { creditDepositManuallyAction, markDepositReviewedAction } from "../wallet/actions";

export const metadata: Metadata = { title: "Deposit" };

const FILTER_LABEL: Record<DepositFilter, string> = {
  review: "Perlu ditinjau",
  ALL: "Semua",
  PAID: "Berhasil",
  WAITING_PAYMENT: "Menunggu bayar",
  EXPIRED: "Kedaluwarsa",
  FAILED: "Gagal",
  CANCELLED: "Dibatalkan",
  REJECTED: "Ditolak verifikasi",
  REVERSED: "Dikembalikan",
};

const MESSAGES: Record<string, { tone: "success" | "warning"; text: string }> = {
  ditinjau: { tone: "success", text: "Deposit ditandai sudah ditinjau." },
  catatan: { tone: "warning", text: "Tulis catatan peninjauan (minimal 3 karakter)." },
  dikreditkan: { tone: "success", text: "Deposit dikreditkan ke saldo pelanggan." },
  "catatan-kredit": { tone: "warning", text: "Tulis bukti mutasi (minimal 5 karakter)." },
  "kredit-ditolak": {
    tone: "warning",
    text: "Deposit ini tidak bisa dikreditkan manual (statusnya sudah berubah).",
  },
  "kredit-gagal": { tone: "warning", text: "Kredit gagal diproses. Coba lagi atau cek log." },
  "reauth-gagal": { tone: "warning", text: "Password atau kode 2FA salah. Aksi tidak dijalankan." },
  "reauth-limit": { tone: "warning", text: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
};

export default function AdminDepositsPage({ searchParams }: PageProps<"/admin/deposits">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Deposits searchParams={searchParams} />
    </Suspense>
  );
}

async function Deposits({ searchParams }: Pick<PageProps<"/admin/deposits">, "searchParams">) {
  await requirePermission("deposits.review");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const raw = one(sp.filter);
  const filter: DepositFilter = (DEPOSIT_FILTERS as readonly string[]).includes(raw ?? "")
    ? (raw as DepositFilter)
    : "review";
  const page = Number(one(sp.hal)) || 1;
  const pesan = one(sp.pesan);
  const q = one(sp.q)?.slice(0, 100) ?? "";
  const data = await listAdminDeposits(filter, page, q);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Deposit</h1>
        <p className="text-body text-muted-foreground">
          Saldo hanya bertambah setelah pembayaran terverifikasi. Deposit yang dibayar setelah kedaluwarsa,
          nominalnya tidak cocok, atau dikembalikan gateway masuk ke &ldquo;Perlu ditinjau&rdquo;. Pelanggan
          mengaku sudah bayar tapi saldo belum masuk? Cari kode DEP-nya, cocokkan dengan mutasi di aplikasi
          merchant, lalu kreditkan manual.
        </p>
      </div>
      {pesan && MESSAGES[pesan] ? (
        <Alert variant={MESSAGES[pesan].tone} role="status">
          {MESSAGES[pesan].text}
        </Alert>
      ) : null}

      <form action="/admin/deposits" className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <label htmlFor="q" className="text-caption text-muted-foreground">
            Cari kode pembayaran (DEP-…) atau email pelanggan
          </label>
          <Input id="q" name="q" defaultValue={q} maxLength={100} />
        </div>
        <Button type="submit" variant="outline">
          Cari
        </Button>
        {q ? (
          <Button asChild variant="ghost">
            <Link href="/admin/deposits">Reset</Link>
          </Button>
        ) : null}
      </form>

      <nav aria-label="Filter deposit" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-1 border-b border-border">
          {DEPOSIT_FILTERS.map((f) => (
            <li key={f}>
              <Link
                href={`/admin/deposits?filter=${f}`}
                aria-current={filter === f ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-label",
                  filter === f
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {FILTER_LABEL[f]}
                {f === "review" ? (
                  <span className="rounded-sm bg-secondary px-1.5 text-caption">{data.reviewCount}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Tidak ada deposit di sini.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.items.map((d) => (
            <li key={d.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
                <div className="min-w-0">
                  <p className="text-label tabular-nums">
                    {formatRupiah(d.amount)} ·{" "}
                    <Link
                      className="underline"
                      href={`/admin/wallet?email=${encodeURIComponent(d.user.email)}`}
                    >
                      {d.user.email}
                    </Link>
                  </p>
                  <p className="text-caption text-muted-foreground">
                    <span className="font-mono">{d.payment?.reference ?? d.id}</span> · {d.provider}
                    {d.payment?.providerReference ? (
                      <>
                        {" "}
                        (<span className="font-mono">{d.payment.providerReference}</span>)
                      </>
                    ) : null}{" "}
                    · dibuat {formatDateTimeWib(d.createdAt)}
                    {d.expiresAt ? ` · batas ${formatDateTimeWib(d.expiresAt)}` : ""}
                    {d.paidAt ? ` · dibayar ${formatDateTimeWib(d.paidAt)}` : ""}
                    {d.payment && d.payment.uniqueCode > 0n
                      ? ` · kode unik ${formatRupiah(d.payment.uniqueCode)}`
                      : ""}
                  </p>
                  {d.reviewNote ? <p className="text-caption">{d.reviewNote}</p> : null}
                </div>
                <span className="shrink-0 rounded-sm bg-secondary px-2 py-0.5 text-caption">
                  {DEPOSIT_STATUS[d.status].label}
                </span>
              </div>
              {(MANUAL_CREDIT_STATUSES as readonly string[]).includes(d.status) ? (
                <details className="rounded-md border border-border p-3">
                  <summary className="cursor-pointer text-label">Sudah dibayar? Kreditkan manual</summary>
                  <form action={creditDepositManuallyAction} className="mt-3 flex flex-col gap-3">
                    <input type="hidden" name="id" value={d.id} />
                    <p className="text-caption text-muted-foreground">
                      Pastikan ada mutasi masuk TEPAT {formatRupiah(d.amount)} di aplikasi merchant sekitar
                      waktu deposit dibuat, dan mutasi itu belum dipakai untuk deposit lain. Saldo pelanggan
                      bertambah {formatRupiah(d.amount)}. Nominal berbeda → pakai adjustment.
                    </p>
                    <div className="flex flex-col gap-1">
                      <label htmlFor={`cnote-${d.id}`} className="text-caption text-muted-foreground">
                        Bukti mutasi (waktu, aplikasi, nominal)
                      </label>
                      <Input id={`cnote-${d.id}`} name="note" required minLength={5} maxLength={300} />
                    </div>
                    <ReauthFields id={`credit-${d.id}`} />
                    <Button type="submit" className="w-fit">
                      Kreditkan {formatRupiah(d.amount)}
                    </Button>
                  </form>
                </details>
              ) : null}
              {d.reviewFlag ? (
                <form action={markDepositReviewedAction} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={d.id} />
                  <div className="flex min-w-64 flex-1 flex-col gap-1">
                    <label htmlFor={`note-${d.id}`} className="text-caption text-muted-foreground">
                      Catatan peninjauan (mis. sudah dikreditkan lewat adjustment / sudah direfund)
                    </label>
                    <Input id={`note-${d.id}`} name="note" required minLength={3} maxLength={300} />
                  </div>
                  <Button type="submit" variant="secondary">
                    Tandai sudah ditinjau
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={data.page}
        pageCount={data.pageCount}
        hrefFor={(p) => `/admin/deposits?filter=${filter}&hal=${p}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
      />
    </div>
  );
}

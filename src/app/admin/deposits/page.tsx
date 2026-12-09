import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { Pagination } from "@/components/catalog/pagination";
import { Pill } from "@/components/admin/pill";
import { AdminEmpty, AdminHeader, AdminSearch, AdminTabs } from "@/components/admin/ui";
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
      <AdminHeader
        title="Deposit"
        description={
          <>
            Saldo hanya bertambah setelah pembayaran terverifikasi. Deposit yang dibayar setelah kedaluwarsa,
            nominalnya tidak cocok, atau dikembalikan gateway masuk ke &ldquo;Perlu ditinjau&rdquo;. Pelanggan
            mengaku sudah bayar tapi saldo belum masuk? Cari kode DEP-nya, cocokkan dengan mutasi di aplikasi
            merchant, lalu kreditkan manual.
          </>
        }
      />
      {pesan && MESSAGES[pesan] ? (
        <Alert variant={MESSAGES[pesan].tone} role="status">
          {MESSAGES[pesan].text}
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3">
        <AdminSearch
          action="/admin/deposits"
          label="Cari kode pembayaran (DEP-…) atau email pelanggan"
          defaultValue={q}
        >
          {q ? (
            <Link
              href="/admin/deposits"
              className="px-2 text-caption font-medium text-muted-foreground hover:text-foreground"
            >
              Reset
            </Link>
          ) : null}
        </AdminSearch>
        <AdminTabs
          label="Filter deposit"
          items={DEPOSIT_FILTERS.map((f) => ({
            href: `/admin/deposits?filter=${f}`,
            label: FILTER_LABEL[f],
            active: filter === f,
            count: f === "review" ? data.reviewCount : undefined,
            attention: true,
          }))}
        />
      </div>

      {data.items.length === 0 ? (
        <AdminEmpty
          title={
            filter === "review"
              ? "Tidak ada deposit yang perlu ditinjau."
              : "Tidak ada deposit di filter ini."
          }
          body={q ? `Pencarian: “${q}”.` : undefined}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {data.items.map((d) => (
            <li
              key={d.id}
              className={cn(
                "flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5",
                d.reviewFlag ? "border-kunyit/70" : "border-garis",
              )}
            >
              <div className="flex flex-wrap items-start gap-x-5 gap-y-3 sm:flex-nowrap">
                <div className="flex min-w-36 flex-col">
                  <span className="text-h3 font-bold tabular-nums">{formatRupiah(d.amount)}</span>
                  {d.payment && d.payment.uniqueCode > 0n ? (
                    <span className="text-caption text-muted-foreground">
                      kode unik {formatRupiah(d.payment.uniqueCode)}
                    </span>
                  ) : null}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <p className="flex flex-wrap items-center gap-2 text-label">
                    <Link
                      href={`/admin/wallet?email=${encodeURIComponent(d.user.email)}`}
                      className="font-semibold text-hijau-kedai hover:underline"
                    >
                      {d.user.email}
                    </Link>
                    <span className="rounded-md bg-krem px-1.5 py-0.5 font-mono text-caption">
                      {d.payment?.reference ?? d.id}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      {d.provider}
                      {d.payment?.providerReference ? (
                        <>
                          {" "}
                          (<span className="font-mono">{d.payment.providerReference}</span>)
                        </>
                      ) : null}
                    </span>
                  </p>
                  <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-caption text-muted-foreground">
                    <li>Dibuat {formatDateTimeWib(d.createdAt)}</li>
                    {d.expiresAt ? <li>Batas {formatDateTimeWib(d.expiresAt)}</li> : null}
                    {d.paidAt ? (
                      <li className="text-foreground">Dibayar {formatDateTimeWib(d.paidAt)}</li>
                    ) : null}
                  </ul>
                  {d.reviewNote ? (
                    <p className="rounded-md bg-kunyit-muda px-2.5 py-1.5 text-caption text-tinta">
                      {d.reviewNote}
                    </p>
                  ) : null}
                </div>
                <Pill tone={DEPOSIT_STATUS[d.status].tone}>{DEPOSIT_STATUS[d.status].label}</Pill>
              </div>
              {(MANUAL_CREDIT_STATUSES as readonly string[]).includes(d.status) ? (
                <details className="kd-accordion rounded-lg border border-garis bg-krem/50 px-4 py-3">
                  <summary className="cursor-pointer text-label font-semibold">
                    Sudah dibayar? Kreditkan manual
                  </summary>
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
                <form
                  action={markDepositReviewedAction}
                  className="flex flex-wrap items-end gap-2 border-t border-dashed border-garis pt-4"
                >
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

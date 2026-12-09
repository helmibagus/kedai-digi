import { Scale, Search, Snowflake } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { AdminHeader } from "@/components/admin/ui";
import { cn } from "@/shared/utils";
import { Pagination } from "@/components/catalog/pagination";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TxList } from "@/components/wallet/tx-list";
import { can } from "@/server/auth/permissions";
import { requireStaff } from "@/server/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { ADJUSTMENT_STATUS } from "@/server/wallet/labels";
import { findCustomerByEmail, getWalletView, listAdjustments, walletTotals } from "@/server/wallet/queries";
import { lastReconcile } from "@/server/wallet/reconcile";
import {
  cancelAdjustmentAction,
  decideAdjustmentAction,
  requestAdjustmentAction,
  runReconcileAction,
  setFrozenAction,
} from "./actions";

export const metadata: Metadata = { title: "Wallet pelanggan" };

const NOTICES: Record<string, { tone: "success" | "warning"; text: string }> = {
  "adj-diajukan": { tone: "success", text: "Adjustment diajukan dan menunggu persetujuan SUPER_ADMIN." },
  "adj-disetujui": { tone: "success", text: "Adjustment disetujui; saldo sudah diperbarui lewat ledger." },
  "adj-ditolak": { tone: "success", text: "Adjustment ditolak." },
  "adj-dibatalkan": { tone: "success", text: "Pengajuan dibatalkan." },
  "adj-tidak-valid": {
    tone: "warning",
    text: "Isi nominal (maks. Rp100.000.000) dan alasan minimal 5 karakter.",
  },
  "adj-diri-sendiri": {
    tone: "warning",
    text: "Pengajuanmu sendiri harus diputuskan oleh SUPER_ADMIN lain.",
  },
  "adj-saldo-kurang": { tone: "warning", text: "Saldo pelanggan tidak cukup untuk dikurangi sebesar itu." },
  "adj-sudah": { tone: "warning", text: "Pengajuan ini sudah diputuskan atau dibatalkan." },
  "adj-alasan-tolak": { tone: "warning", text: "Tulis alasan penolakan." },
  "reauth-gagal": { tone: "warning", text: "Password atau kode 2FA salah. Aksi tidak dijalankan." },
  "reauth-limit": { tone: "warning", text: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
  dibekukan: { tone: "success", text: "Wallet dibekukan; pelanggan tidak bisa memakai saldo untuk belanja." },
  diaktifkan: { tone: "success", text: "Wallet aktif kembali." },
  "beku-alasan": { tone: "warning", text: "Tulis alasan minimal 5 karakter." },
  "rekon-ok": { tone: "success", text: "Rekonsiliasi selesai: semua saldo cocok dengan ledger." },
  "rekon-selisih": {
    tone: "warning",
    text: "Rekonsiliasi menemukan selisih. Lihat detail di status di bawah.",
  },
  "rekon-gagal": { tone: "warning", text: "Rekonsiliasi gagal dijalankan. Detail tercatat di log." },
  "tidak-ditemukan": { tone: "warning", text: "Pelanggan dengan email itu tidak ditemukan." },
  gagal: { tone: "warning", text: "Aksi tidak bisa dijalankan. Muat ulang halaman dan coba lagi." },
};

export default function AdminWalletPage({ searchParams }: PageProps<"/admin/wallet">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminWallet searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminWallet({ searchParams }: Pick<PageProps<"/admin/wallet">, "searchParams">) {
  const user = await requireStaff();
  const canRequest = can(user.role, "wallet.adjust.request");
  const canApprove = can(user.role, "wallet.adjust.approve");
  const canReview = can(user.role, "deposits.review");
  if (!canRequest && !canApprove && !canReview) {
    return <Alert variant="warning">Halaman ini untuk FINANCE, ADMIN, dan SUPER_ADMIN.</Alert>;
  }

  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const email = one(sp.email)?.trim().slice(0, 200) || null;
  const page = Number(one(sp.hal)) || 1;
  const notice = NOTICES[one(sp.pesan) ?? ""];

  const [totals, recon, pending, customer] = await Promise.all([
    walletTotals(),
    lastReconcile(),
    listAdjustments({ status: "PENDING" }),
    email ? findCustomerByEmail(email) : Promise.resolve(null),
  ]);
  const view = customer ? await getWalletView(customer.id, { page }) : null;
  const history = view?.wallet ? await listAdjustments({ walletId: view.wallet.id, take: 20 }) : [];

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Wallet pelanggan"
        description="Semua perubahan saldo tercatat di ledger yang tidak bisa diubah. Koreksi dilakukan lewat adjustment yang diajukan FINANCE/ADMIN dan disetujui SUPER_ADMIN."
      />

      {notice ? (
        <Alert variant={notice.tone} role="status">
          {notice.text}
        </Alert>
      ) : null}

      <section
        aria-label="Ringkasan"
        className="grid overflow-hidden rounded-xl border border-garis bg-card sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
      >
        <div className="flex flex-col gap-1 bg-hijau-kedai p-5 text-putih">
          <p className="text-caption text-putih/75">Total saldo pelanggan (kewajiban)</p>
          <p className="text-h1 leading-tight font-bold tabular-nums">{formatRupiah(totals.totalBalance)}</p>
          <p className="text-caption text-putih/75">
            {totals.wallets} wallet, {totals.frozen} dibekukan
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 p-5">
          <p className="flex items-center gap-2 text-label font-semibold">
            <Scale aria-hidden="true" className="size-4 text-hijau-kedai" /> Rekonsiliasi ledger
            {recon ? (
              <Pill tone={recon.status === "FAILED" ? "bad" : recon.status === "RUNNING" ? "wait" : "ok"}>
                {recon.status === "FAILED" ? "Selisih" : recon.status === "RUNNING" ? "Berjalan" : "Cocok"}
              </Pill>
            ) : null}
          </p>
          <p
            className={
              recon?.status === "FAILED"
                ? "text-caption text-destructive"
                : "text-caption text-muted-foreground"
            }
          >
            {recon
              ? `${formatDateTimeWib(recon.startedAt)}, ${recon.status === "SUCCEEDED" ? `cocok (${recon.itemCount ?? 0} wallet)` : recon.status === "RUNNING" ? "berjalan" : `SELISIH: ${recon.error ?? "lihat log"}`}`
              : "Belum pernah dijalankan. Otomatis setiap malam."}
          </p>
          {canReview ? (
            <form action={runReconcileAction}>
              <Button type="submit" variant="outline" size="sm">
                Jalankan sekarang
              </Button>
            </form>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="pending" className="flex flex-col gap-3">
        <h2 id="pending" className="flex items-center gap-2 text-h3">
          Adjustment menunggu persetujuan
          <span
            className={cn(
              "rounded-full px-2 text-caption font-bold tabular-nums",
              pending.length ? "bg-kunyit text-tinta" : "bg-krem text-muted-foreground",
            )}
          >
            {pending.length}
          </span>
        </h2>
        {pending.length === 0 ? (
          <p className="rounded-xl border border-garis bg-card px-4 py-3 text-caption text-muted-foreground">
            Tidak ada pengajuan.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pending.map((a) => (
              <li
                key={a.id}
                className="flex flex-col gap-3 rounded-xl border border-kunyit/70 bg-card p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-label">
                      <span
                        className={cn(
                          "text-h3 font-bold tabular-nums",
                          a.direction === "CREDIT" ? "text-success" : "text-destructive",
                        )}
                      >
                        {a.direction === "CREDIT" ? "+" : "−"}
                        {formatRupiah(a.amount)}
                      </span>
                      <a
                        className="font-semibold text-hijau-kedai hover:underline"
                        href={`/admin/wallet?email=${encodeURIComponent(a.wallet.user.email)}`}
                      >
                        {a.wallet.user.email}
                      </a>
                    </p>
                    <p className="text-caption text-muted-foreground">
                      Saldo saat ini {formatRupiah(a.wallet.balance)}, diajukan {a.requestedBy.email},{" "}
                      {formatDateTimeWib(a.createdAt)}
                    </p>
                    <p className="text-body">Alasan: {a.reason}</p>
                  </div>
                </div>
                {canApprove && a.requestedById !== user.id ? (
                  <form
                    action={decideAdjustmentAction}
                    className="flex flex-wrap items-end gap-3 border-t border-dashed border-garis pt-4"
                  >
                    <input type="hidden" name="id" value={a.id} />
                    {email ? <input type="hidden" name="email" value={email} /> : null}
                    <ReauthFields id={a.id} />
                    <div className="flex min-w-48 flex-1 flex-col gap-1">
                      <label htmlFor={`note-${a.id}`} className="text-caption text-muted-foreground">
                        Catatan (wajib bila menolak)
                      </label>
                      <Input id={`note-${a.id}`} name="note" maxLength={500} />
                    </div>
                    <Button type="submit" name="intent" value="approve">
                      Setujui
                    </Button>
                    <Button type="submit" name="intent" value="reject" variant="outline">
                      Tolak
                    </Button>
                  </form>
                ) : a.requestedById === user.id ? (
                  <form action={cancelAdjustmentAction} className="flex items-center gap-3">
                    <input type="hidden" name="id" value={a.id} />
                    {email ? <input type="hidden" name="email" value={email} /> : null}
                    <span className="text-caption text-muted-foreground">
                      Pengajuanmu — menunggu SUPER_ADMIN lain.
                    </span>
                    <Button type="submit" variant="outline" size="sm">
                      Batalkan
                    </Button>
                  </form>
                ) : (
                  <p className="text-caption text-muted-foreground">Menunggu keputusan SUPER_ADMIN.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="cari" className="flex flex-col gap-4">
        <h2 id="cari" className="text-h3">
          Buka wallet pelanggan
        </h2>
        <form
          action="/admin/wallet"
          role="search"
          className="flex w-full max-w-2xl items-center gap-2 rounded-xl border border-garis bg-card p-1.5 pl-3.5 focus-within:border-hijau-kedai"
        >
          <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <label htmlFor="email" className="sr-only">
            Email pelanggan
          </label>
          <input
            id="email"
            name="email"
            type="email"
            defaultValue={email ?? ""}
            placeholder="email@pelanggan.com"
            required
            className="min-h-9 min-w-0 flex-1 bg-transparent text-body outline-none"
          />
          <Button type="submit" size="sm">
            Cari
          </Button>
        </form>

        {email && !customer ? (
          <Alert variant="warning">Pelanggan dengan email itu tidak ditemukan.</Alert>
        ) : null}

        {customer ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-garis bg-card p-5">
              <div>
                <p className="text-label font-semibold">{customer.name ?? customer.email}</p>
                <p className="text-caption text-muted-foreground">
                  {customer.email}, {customer.role}, terdaftar {formatDateTimeWib(customer.createdAt)}
                </p>
                <p className="mt-3 text-caption text-muted-foreground">Saldo</p>
                <p className="text-h1 leading-tight font-bold tabular-nums">
                  {formatRupiah(view?.wallet?.balance ?? 0n)}
                </p>
                {view?.wallet?.status === "FROZEN" ? (
                  <p className="mt-1 flex items-center gap-1 text-caption text-warning">
                    <Snowflake aria-hidden="true" className="size-4" /> Dibekukan:{" "}
                    {view.wallet.frozenReason ?? "—"}
                  </p>
                ) : (
                  <Badge variant="success" className="mt-1">
                    Aktif
                  </Badge>
                )}
              </div>
              {canApprove ? (
                <form
                  action={setFrozenAction}
                  className="flex w-full max-w-md flex-col gap-2 rounded-lg bg-krem p-4"
                >
                  <input type="hidden" name="userId" value={customer.id} />
                  <input type="hidden" name="email" value={customer.email} />
                  <input
                    type="hidden"
                    name="intent"
                    value={view?.wallet?.status === "FROZEN" ? "unfreeze" : "freeze"}
                  />
                  <label htmlFor="freeze-reason" className="text-caption text-muted-foreground">
                    Alasan {view?.wallet?.status === "FROZEN" ? "mengaktifkan" : "membekukan"}
                  </label>
                  <Input id="freeze-reason" name="reason" maxLength={300} required />
                  <ReauthFields id="freeze" />
                  <Button type="submit" variant="outline">
                    {view?.wallet?.status === "FROZEN" ? "Aktifkan wallet" : "Bekukan wallet"}
                  </Button>
                </form>
              ) : null}
            </div>

            {canRequest ? (
              <form
                action={requestAdjustmentAction}
                className="flex flex-col gap-3 rounded-xl border border-garis bg-card p-5"
              >
                <h3 className="text-label font-semibold">Ajukan adjustment saldo</h3>
                <input type="hidden" name="userId" value={customer.id} />
                <input type="hidden" name="email" value={customer.email} />
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="direction" className="text-caption text-muted-foreground">
                      Jenis
                    </label>
                    <select
                      id="direction"
                      name="direction"
                      className="h-11 rounded-lg border border-input bg-card px-3 text-body"
                      defaultValue="CREDIT"
                    >
                      <option value="CREDIT">Tambah saldo</option>
                      <option value="DEBIT">Kurangi saldo</option>
                    </select>
                  </div>
                  <div className="flex w-40 flex-col gap-1">
                    <label htmlFor="amount" className="text-caption text-muted-foreground">
                      Nominal (Rp)
                    </label>
                    <Input id="amount" name="amount" inputMode="numeric" required maxLength={12} />
                  </div>
                  <div className="flex min-w-64 flex-1 flex-col gap-1">
                    <label htmlFor="reason" className="text-caption text-muted-foreground">
                      Alasan (tercatat di audit log)
                    </label>
                    <Input id="reason" name="reason" required minLength={5} maxLength={500} />
                  </div>
                  <Button type="submit" variant="secondary">
                    Ajukan
                  </Button>
                </div>
              </form>
            ) : null}

            {history.length ? (
              <section aria-labelledby="riwayat-adj" className="flex flex-col gap-2">
                <h3 id="riwayat-adj" className="text-label font-semibold">
                  Riwayat adjustment
                </h3>
                <ul className="divide-y divide-garis rounded-xl border border-garis bg-card">
                  {history.map((a) => (
                    <li
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-body"
                    >
                      <span>
                        {a.direction === "CREDIT" ? "+" : "−"}
                        <strong className="tabular-nums">{formatRupiah(a.amount)}</strong>{" "}
                        <span className="text-muted-foreground">{a.reason}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                        <Pill
                          tone={a.status === "APPROVED" ? "ok" : a.status === "PENDING" ? "wait" : "muted"}
                        >
                          {ADJUSTMENT_STATUS[a.status]}
                        </Pill>
                        {a.requestedBy.email}
                        {a.decidedBy ? ` → ${a.decidedBy.email}` : ""}, {formatDateTimeWib(a.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-labelledby="mutasi-admin" className="flex flex-col gap-2">
              <h3 id="mutasi-admin" className="text-label font-semibold">
                Mutasi
              </h3>
              <TxList items={view?.items ?? []} showReference />
              {view ? (
                <Pagination
                  page={view.page}
                  pageCount={view.pageCount}
                  hrefFor={(p) => `/admin/wallet?email=${encodeURIComponent(customer.email)}&hal=${p}`}
                />
              ) : null}
            </section>
          </div>
        ) : null}
      </section>
    </div>
  );
}

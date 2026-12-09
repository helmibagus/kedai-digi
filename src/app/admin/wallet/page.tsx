import { Scale, Search, Snowflake } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TxList } from "@/components/wallet/tx-list";
import { can } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/lib/format";
import { ADJUSTMENT_STATUS } from "@/lib/wallet/labels";
import { findCustomerByEmail, getWalletView, listAdjustments, walletTotals } from "@/lib/wallet/queries";
import { lastReconcile } from "@/lib/wallet/reconcile";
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

function ReauthFields({ id }: { id: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <div className="flex flex-col gap-1">
        <label htmlFor={`pw-${id}`} className="text-caption text-muted-foreground">
          Password kamu
        </label>
        <Input
          id={`pw-${id}`}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="w-44"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`code-${id}`} className="text-caption text-muted-foreground">
          Kode 2FA
        </label>
        <Input
          id={`code-${id}`}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          className="w-28"
        />
      </div>
    </div>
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
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Wallet pelanggan</h1>
        <p className="text-body text-muted-foreground">
          Semua perubahan saldo tercatat di ledger yang tidak bisa diubah. Koreksi dilakukan lewat adjustment
          yang diajukan FINANCE/ADMIN dan disetujui SUPER_ADMIN.
        </p>
      </div>

      {notice ? (
        <Alert variant={notice.tone} role="status">
          {notice.text}
        </Alert>
      ) : null}

      <section aria-label="Ringkasan" className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-caption text-muted-foreground">Total saldo pelanggan (kewajiban)</p>
          <p className="text-harga tabular-nums">{formatRupiah(totals.totalBalance)}</p>
          <p className="text-caption text-muted-foreground">
            {totals.wallets} wallet · {totals.frozen} dibekukan
          </p>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 sm:col-span-2">
          <p className="flex items-center gap-2 text-label">
            <Scale aria-hidden="true" className="size-4 text-primary" /> Rekonsiliasi ledger
          </p>
          <p
            className={
              recon?.status === "FAILED"
                ? "text-caption text-destructive"
                : "text-caption text-muted-foreground"
            }
          >
            {recon
              ? `${formatDateTimeWib(recon.startedAt)} · ${recon.status === "SUCCEEDED" ? `cocok (${recon.itemCount ?? 0} wallet)` : recon.status === "RUNNING" ? "berjalan" : `SELISIH: ${recon.error ?? "lihat log"}`}`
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
        <h2 id="pending" className="text-h2">
          Adjustment menunggu persetujuan{" "}
          <span className="text-body font-normal text-muted-foreground">({pending.length})</span>
        </h2>
        {pending.length === 0 ? (
          <p className="text-body text-muted-foreground">Tidak ada pengajuan.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pending.map((a) => (
              <li key={a.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-label">
                      {a.direction === "CREDIT" ? "Tambah" : "Kurangi"} {formatRupiah(a.amount)} ·{" "}
                      <a
                        className="underline"
                        href={`/admin/wallet?email=${encodeURIComponent(a.wallet.user.email)}`}
                      >
                        {a.wallet.user.email}
                      </a>
                    </p>
                    <p className="text-caption text-muted-foreground">
                      Saldo saat ini {formatRupiah(a.wallet.balance)} · diajukan {a.requestedBy.email},{" "}
                      {formatDateTimeWib(a.createdAt)}
                    </p>
                    <p className="text-body">Alasan: {a.reason}</p>
                  </div>
                </div>
                {canApprove && a.requestedById !== user.id ? (
                  <form action={decideAdjustmentAction} className="flex flex-wrap items-end gap-3">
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
        <h2 id="cari" className="text-h2">
          Cari pelanggan
        </h2>
        <form action="/admin/wallet" className="flex max-w-lg gap-2" role="search">
          <label htmlFor="email" className="sr-only">
            Email pelanggan
          </label>
          <Input
            id="email"
            name="email"
            type="email"
            defaultValue={email ?? ""}
            placeholder="email@pelanggan.com"
            required
          />
          <Button type="submit" variant="secondary">
            <Search aria-hidden="true" /> Cari
          </Button>
        </form>

        {email && !customer ? (
          <Alert variant="warning">Pelanggan dengan email itu tidak ditemukan.</Alert>
        ) : null}

        {customer ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-border bg-card p-5">
              <div>
                <p className="text-label">{customer.name ?? customer.email}</p>
                <p className="text-caption text-muted-foreground">
                  {customer.email} · {customer.role} · terdaftar {formatDateTimeWib(customer.createdAt)}
                </p>
                <p className="mt-2 text-harga tabular-nums">{formatRupiah(view?.wallet?.balance ?? 0n)}</p>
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
                <form action={setFrozenAction} className="flex max-w-md flex-col gap-2">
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
                className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5"
              >
                <h3 className="text-h3">Ajukan adjustment saldo</h3>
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
                      className="h-11 rounded-md border border-input bg-card px-3 text-body"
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
                <h3 id="riwayat-adj" className="text-h3">
                  Riwayat adjustment
                </h3>
                <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                  {history.map((a) => (
                    <li
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-body"
                    >
                      <span>
                        {a.direction === "CREDIT" ? "+" : "−"}
                        {formatRupiah(a.amount)} · {a.reason}
                      </span>
                      <span className="text-caption text-muted-foreground">
                        {ADJUSTMENT_STATUS[a.status]} · {a.requestedBy.email}
                        {a.decidedBy ? ` → ${a.decidedBy.email}` : ""} · {formatDateTimeWib(a.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section aria-labelledby="mutasi-admin" className="flex flex-col gap-2">
              <h3 id="mutasi-admin" className="text-h3">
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

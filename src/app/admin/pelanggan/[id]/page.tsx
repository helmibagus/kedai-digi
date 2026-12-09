import { ShieldCheck, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pill } from "@/components/admin/pill";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { AdminHeader } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCustomer, getRiskSignals } from "@/server/admin/customers";
import { can, type Role } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { DEPOSIT_STATUS, TX_LABEL } from "@/server/wallet/labels";
import { cn } from "@/shared/utils";
import {
  addNoteAction,
  freezeWalletAction,
  resendVerificationAction,
  resetTwoFactorAction,
  suspendUserAction,
} from "../actions";

export const metadata: Metadata = { title: "Detail pelanggan" };

const MESSAGES: Record<string, { tone: "success" | "warning"; text: string }> = {
  dibekukan: { tone: "success", text: "Wallet dibekukan. Pembelian ditahan; deposit tetap bisa masuk." },
  dicairkan: { tone: "success", text: "Wallet aktif kembali." },
  ditangguhkan: { tone: "success", text: "Akun ditangguhkan dan semua sesinya dikeluarkan." },
  diaktifkan: { tone: "success", text: "Akun aktif kembali." },
  "2fa-direset": { tone: "success", text: "2FA pelanggan direset; pelanggan diberi tahu lewat email." },
  catatan: { tone: "success", text: "Catatan ditambahkan." },
  "verifikasi-terkirim": { tone: "success", text: "Email verifikasi dikirim ulang." },
  "reauth-gagal": { tone: "warning", text: "Password atau kode 2FA salah. Aksi tidak dijalankan." },
  "reauth-limit": { tone: "warning", text: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
};

const TICKET_STATUS: Record<string, string> = {
  OPEN: "Terbuka",
  WAITING_CUSTOMER: "Menunggu pelanggan",
  IN_PROGRESS: "Diproses",
  RESOLVED: "Selesai",
  CLOSED: "Ditutup",
};

export default function CustomerPage({ params, searchParams }: PageProps<"/admin/pelanggan/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Customer params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Customer({ params, searchParams }: PageProps<"/admin/pelanggan/[id]">) {
  const staff = await requirePermission("customers.view");
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const sp = await searchParams;
  const pesan = Array.isArray(sp.pesan) ? sp.pesan[0] : sp.pesan;
  const [c, risk] = await Promise.all([getCustomer(id), getRiskSignals(id)]);
  if (!c) notFound();
  const role = staff.role as Role;
  const canManage = can(role, "customers.manage");
  const canReset2fa = can(role, "customers.reset2fa");
  const msg = pesan ? (MESSAGES[pesan] ?? { tone: "warning" as const, text: pesan.slice(0, 200) }) : null;
  const frozen = c.wallet?.status === "FROZEN";
  const suspended = c.status === "SUSPENDED";

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        back={{ href: "/admin/pelanggan", label: "Semua pelanggan" }}
        title={
          <span className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 -rotate-6 place-items-center rounded-xl bg-hijau-kedai text-h3 font-bold text-kunyit sm:size-12"
            >
              {c.email.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 break-all">{c.email}</span>
          </span>
        }
        meta={
          <>
            {suspended ? <Pill tone="bad">Ditangguhkan</Pill> : <Pill>Aktif</Pill>}
            {frozen ? <Pill tone="bad">Wallet beku</Pill> : null}
            {!c.emailVerifiedAt ? <Pill tone="muted">Belum verifikasi email</Pill> : null}
            <Pill tone={c.twoFactorEnabled ? "ok" : "muted"}>
              2FA {c.twoFactorEnabled ? "aktif" : "tidak aktif"}
            </Pill>
          </>
        }
        description={
          <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-caption">
            <li>{c.name ?? "Tanpa nama"}</li>
            {c.phone ? <li>{c.phone}</li> : null}
            <li>Bergabung {formatDateTimeWib(c.createdAt)}</li>
            <li>Login terakhir {c.lastLoginAt ? formatDateTimeWib(c.lastLoginAt) : "belum ada"}</li>
          </ul>
        }
      />
      {msg ? <Alert variant={msg.tone}>{msg.text}</Alert> : null}
      {frozen && c.wallet?.frozenReason ? (
        <Alert variant="warning">Alasan pembekuan: {c.wallet.frozenReason}</Alert>
      ) : null}

      <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-garis bg-card sm:grid-cols-4">
        <Stat label="Saldo" value={formatRupiah(c.wallet?.balance ?? 0n)} strong />
        <Stat label="Total belanja" value={formatRupiah(c.stats.spent)} />
        <Stat label="Total deposit" value={formatRupiah(c.stats.deposited)} />
        <Stat label="Pesanan" value={String(c.stats.orders)} />
      </dl>

      <section
        aria-labelledby="risiko"
        className={cn(
          "flex flex-col gap-2 rounded-xl border p-4 sm:p-5",
          risk.flags.length ? "border-kunyit/70 bg-kunyit-muda/60" : "border-garis bg-card",
        )}
      >
        <h2 id="risiko" className="flex items-center gap-2 text-label font-semibold">
          {risk.flags.length ? (
            <TriangleAlert aria-hidden="true" className="size-4 text-warning" />
          ) : (
            <ShieldCheck aria-hidden="true" className="size-4 text-hijau-daun" />
          )}
          Sinyal risiko
        </h2>
        {risk.flags.length ? (
          <ul className="list-disc pl-5 text-body">
            {risk.flags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-muted-foreground">Tidak ada sinyal yang perlu diperiksa.</p>
        )}
        <p className="text-caption text-muted-foreground">
          90 hari: {risk.manualRefunds} refund manual, {risk.autoRefunds} refund otomatis (pesanan gagal),{" "}
          {risk.reviewedDeposits} deposit pernah ditinjau. Ini petunjuk untuk diperiksa, bukan bukti; IP bisa
          dipakai bersama.
        </p>
        {risk.sharedAccounts.length ? (
          <ul className="flex flex-col gap-1 text-caption">
            {risk.sharedAccounts.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-3">
                <Link
                  href={`/admin/pelanggan/${a.id}`}
                  className="font-semibold text-hijau-kedai hover:underline"
                >
                  {a.email}
                </Link>
                <span className="text-muted-foreground">IP {a.ip}</span>
                <span className="text-muted-foreground">
                  {a.status === "ACTIVE" ? "aktif" : a.status === "SUSPENDED" ? "ditangguhkan" : "dihapus"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Mutasi saldo terakhir">
          {c.wallet?.transactions.length ? (
            <ul className="divide-y divide-garis text-caption">
              {c.wallet.transactions.map((t) => (
                <li key={t.id} className="flex justify-between gap-3 py-2">
                  <span>
                    {TX_LABEL[t.type]}
                    {t.note ? <span className="block text-muted-foreground">{t.note}</span> : null}
                    <span className="block text-muted-foreground">{formatDateTimeWib(t.createdAt)}</span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span
                      className={t.direction === "CREDIT" ? "font-semibold text-success" : "font-semibold"}
                    >
                      {t.direction === "CREDIT" ? "+" : "−"}
                      {formatRupiah(t.amount)}
                    </span>
                    <span className="block text-muted-foreground">{formatRupiah(t.balanceAfter)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="Pesanan terakhir">
            {c.orders.length ? (
              <ul className="divide-y divide-garis text-caption">
                {c.orders.map((o) => (
                  <li key={o.orderNumber} className="flex items-center justify-between gap-3 py-2">
                    <Link
                      href={`/admin/pesanan/${o.orderNumber}`}
                      className="font-mono font-semibold text-hijau-kedai hover:underline"
                    >
                      {o.orderNumber}
                    </Link>
                    <span className="tabular-nums">{formatRupiah(o.totalAmount)}</span>
                    <OrderStatusBadge status={o.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty />
            )}
          </Panel>
          <Panel title="Deposit terakhir">
            {c.deposits.length ? (
              <ul className="divide-y divide-garis text-caption">
                {c.deposits.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                    <Link
                      href={`/admin/deposits?q=${d.payment?.reference ?? ""}`}
                      className="font-mono font-semibold text-hijau-kedai hover:underline"
                    >
                      {d.payment?.reference ?? d.id.slice(0, 8)}
                    </Link>
                    <span className="tabular-nums">{formatRupiah(d.amount)}</span>
                    {d.reviewFlag ? (
                      <Pill tone="wait">Perlu ditinjau</Pill>
                    ) : (
                      <Pill tone={DEPOSIT_STATUS[d.status].tone}>{DEPOSIT_STATUS[d.status].label}</Pill>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty />
            )}
          </Panel>
          <Panel title="Tiket">
            {c.tickets.length ? (
              <ul className="divide-y divide-garis text-caption">
                {c.tickets.map((t) => (
                  <li key={t.ticketNumber} className="flex items-center justify-between gap-3 py-2">
                    <Link
                      href={`/admin/tiket/${t.ticketNumber}`}
                      className="min-w-0 truncate font-semibold text-hijau-kedai hover:underline"
                    >
                      {t.subject}
                    </Link>
                    <Pill tone={t.status === "RESOLVED" || t.status === "CLOSED" ? "muted" : "ok"}>
                      {TICKET_STATUS[t.status]}
                    </Pill>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty />
            )}
          </Panel>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Catatan internal">
          <form action={addNoteAction} className="flex flex-col gap-2">
            <input type="hidden" name="userId" value={c.id} />
            <textarea
              name="body"
              required
              maxLength={2000}
              rows={2}
              placeholder="Hanya terlihat oleh staf"
              className="rounded-lg border border-garis bg-card px-3 py-2 text-body focus-visible:border-hijau-kedai focus-visible:outline-none"
              aria-label="Catatan internal baru"
            />
            <Button type="submit" size="sm" variant="outline" className="w-fit">
              Tambah catatan
            </Button>
          </form>
          {c.customerNotes.length ? (
            <ul className="mt-3 flex flex-col gap-2">
              {c.customerNotes.map((n) => (
                <li
                  key={n.id}
                  className="rounded-lg border-l-4 border-kunyit bg-kunyit-muda/60 px-3 py-2 text-body"
                >
                  <p className="whitespace-pre-wrap">{n.body}</p>
                  <p className="text-caption text-muted-foreground">
                    {n.author.name ?? n.author.email}, {formatDateTimeWib(n.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>

        <Panel title="Tindakan akun">
          <div className="flex flex-col gap-4">
            {!c.emailVerifiedAt ? (
              <form action={resendVerificationAction}>
                <input type="hidden" name="userId" value={c.id} />
                <Button type="submit" variant="outline" size="sm">
                  Kirim ulang email verifikasi
                </Button>
              </form>
            ) : null}
            {canManage ? (
              <>
                <Guarded
                  action={freezeWalletAction}
                  userId={c.id}
                  hidden={{ frozen: frozen ? "0" : "1" }}
                  summary={frozen ? "Cairkan wallet" : "Bekukan wallet"}
                  note={
                    frozen
                      ? "Pelanggan bisa berbelanja lagi."
                      : "Pembelian ditahan; deposit tetap bisa masuk. Pelanggan tetap bisa login."
                  }
                  danger={!frozen}
                />
                <Guarded
                  action={suspendUserAction}
                  userId={c.id}
                  hidden={{ suspended: suspended ? "0" : "1" }}
                  summary={suspended ? "Aktifkan kembali akun" : "Tangguhkan akun"}
                  note={
                    suspended
                      ? "Pelanggan bisa login lagi."
                      : "Pelanggan dikeluarkan dari semua perangkat dan tidak bisa login."
                  }
                  danger={!suspended}
                />
              </>
            ) : null}
            {canReset2fa && c.twoFactorEnabled ? (
              <Guarded
                action={resetTwoFactorAction}
                userId={c.id}
                summary="Reset 2FA (SUPER_ADMIN)"
                note="Pastikan identitas pelanggan sudah diverifikasi (mis. lewat email terdaftar). Pelanggan diberi tahu lewat email."
                danger
              />
            ) : null}
            {!canManage && !canReset2fa ? (
              <p className="text-caption text-muted-foreground">
                Role kamu hanya bisa melihat data dan menambah catatan.
              </p>
            ) : null}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Guarded({
  action,
  userId,
  hidden = {},
  summary,
  note,
  danger,
}: {
  action: (formData: FormData) => Promise<void>;
  userId: string;
  hidden?: Record<string, string>;
  summary: string;
  note: string;
  danger?: boolean;
}) {
  const key = `${summary}-${userId}`.replace(/\W+/g, "-");
  return (
    <details
      className={cn(
        "kd-accordion rounded-lg border px-4 py-3",
        danger ? "border-destructive/30 bg-destructive/[0.03]" : "border-garis bg-krem/50",
      )}
    >
      <summary className={cn("cursor-pointer text-label font-semibold", danger && "text-destructive")}>
        {summary}
      </summary>
      <form action={action} className="mt-3 flex flex-col gap-2">
        <input type="hidden" name="userId" value={userId} />
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <p className="text-caption text-muted-foreground">{note}</p>
        <Input
          name="reason"
          placeholder="Alasan (wajib, tercatat di audit log)"
          required
          minLength={5}
          maxLength={300}
          aria-label="Alasan"
        />
        <ReauthFields id={key} />
        <Button type="submit" size="sm" variant={danger ? "destructive" : "default"} className="w-fit">
          {summary}
        </Button>
      </form>
    </details>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-garis bg-card p-4 sm:p-5">
      <h2 className="text-label font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-0.5 border-garis px-4 py-3.5 [&:not(:first-child)]:border-l max-sm:[&:nth-child(3)]:border-l-0 max-sm:[&:nth-child(n+3)]:border-t",
        strong && "bg-hijau-kedai text-putih",
      )}
    >
      <dt className={cn("text-caption", strong ? "text-putih/75" : "text-muted-foreground")}>{label}</dt>
      <dd className="text-h3 font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function Empty() {
  return (
    <p className="rounded-lg bg-krem px-3 py-4 text-center text-caption text-muted-foreground">Belum ada.</p>
  );
}

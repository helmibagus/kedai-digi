import {
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock,
  LifeBuoy,
  Loader2,
  QrCode,
  ReceiptText,
  ShieldCheck,
  Store,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ProductGrid } from "@/components/catalog/product-card";
import { ProductLogo } from "@/components/catalog/product-logo";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Button } from "@/components/ui/button";
import { getCustomerHome } from "@/server/account/home";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { TX_LABEL } from "@/server/wallet/labels";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}

const TOPUP = [20_000, 50_000, 100_000];

const ACTIONS = [
  { href: "/produk", label: "Belanja", hint: "Lihat katalog", icon: Store },
  { href: "/dashboard/pesanan", label: "Pesanan", hint: "Buka data akun", icon: ReceiptText },
  { href: "/dashboard/wallet", label: "Mutasi saldo", hint: "Riwayat transaksi", icon: Wallet },
  { href: "/dashboard/bantuan", label: "Bantuan", hint: "Buat tiket", icon: LifeBuoy },
];

async function DashboardContent() {
  const user = await requireUser("/dashboard");
  const home = await getCustomerHome(user.id);
  const first = user.name?.split(" ")[0];

  const steps = [
    { done: true, label: "Buat akun & verifikasi email", href: "/dashboard/security" },
    { done: home.milestones.firstDeposit, label: "Isi saldo pertama lewat QRIS", href: "/dashboard/deposit" },
    { done: home.milestones.firstOrder, label: "Beli produk pertama", href: "/produk" },
    { done: user.twoFactorEnabled, label: "Aktifkan 2FA untuk keamanan", href: "/dashboard/security" },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-h1">Halo{first ? `, ${first}` : ""}!</h1>
          <p className="text-body text-muted-foreground">
            {home.stats.orders ? "Senang melihatmu lagi. Mau belanja apa hari ini?" : "Yuk mulai belanja produk digital."}
          </p>
        </div>
      </header>

      {home.openDeposit ? (
        <Link
          href={`/dashboard/deposit/${home.openDeposit.id}`}
          className="flex items-center gap-3 rounded-lg border border-kunyit/70 bg-kunyit-muda p-4 transition-colors hover:bg-kunyit-muda/70"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-md bg-kunyit text-tinta">
            <QrCode aria-hidden="true" className="size-5" />
          </span>
          <span className="flex-1">
            <span className="block text-label">Pembayaran QRIS belum selesai</span>
            <span className="text-caption text-muted-foreground">
              Bayar tepat {formatRupiah(home.openDeposit.amount)}
              {home.openDeposit.expiresAt ? ` sebelum ${formatDateTimeWib(home.openDeposit.expiresAt)}` : ""}.
            </span>
          </span>
          <span className="text-label text-primary">Lanjutkan</span>
          <ChevronRight aria-hidden="true" className="size-4 text-primary" />
        </Link>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Saldo + isi cepat */}
        <section
          aria-labelledby="saldo"
          className="motif-piksel relative flex flex-col justify-between gap-5 overflow-hidden rounded-xl bg-hijau-kedai p-6 text-putih shadow-angkat"
        >
          <div className="relative flex flex-col gap-1">
            <p id="saldo" className="flex items-center gap-2 text-label text-putih/85">
              <Wallet aria-hidden="true" className="size-5" /> Saldo Kedai Digi
            </p>
            <p className="text-display tabular-nums">{formatRupiah(home.balance)}</p>
            <p className="text-caption text-putih/75">
              {home.walletFrozen
                ? "Saldo sedang dibekukan. Hubungi kami lewat tiket."
                : "Untuk belanja di Kedai Digi, tidak dapat dicairkan."}
            </p>
          </div>
          <div className="relative flex flex-col gap-2">
            <p className="text-caption text-putih/80">Isi cepat lewat QRIS</p>
            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
              {TOPUP.map((n) => (
                <Link
                  key={n}
                  href={`/dashboard/deposit?nominal=${n}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-putih/30 px-3 text-label tabular-nums transition-colors hover:bg-hijau-tua sm:px-4"
                >
                  {formatRupiah(BigInt(n))}
                </Link>
              ))}
              <Button asChild size="lg" variant="accent" className="col-span-3 sm:col-auto">
                <Link href="/dashboard/deposit">
                  <ArrowDownToLine aria-hidden="true" /> Nominal lain
                </Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Langkah awal atau ringkasan belanja */}
        {doneCount < steps.length ? (
          <section aria-labelledby="mulai" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="mulai" className="text-h3">
                Mulai di Kedai Digi
              </h2>
              <span className="text-caption text-muted-foreground tabular-nums">
                {doneCount}/{steps.length} selesai
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-secondary"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={doneCount}
              aria-label="Langkah awal"
            >
              <span
                className="block h-full rounded-full bg-primary transition-[width] duration-500"
                style={{ width: `${(doneCount / steps.length) * 100}%` }}
              />
            </div>
            <ol className="flex flex-col gap-1">
              {steps.map((s) => (
                <li key={s.label}>
                  <Link
                    href={s.href}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-md px-2 transition-colors hover:bg-secondary/60",
                      s.done && "text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full border",
                        s.done ? "border-primary bg-primary text-primary-foreground" : "border-border",
                      )}
                    >
                      {s.done ? <Check aria-hidden="true" className="size-4" /> : null}
                    </span>
                    <span className="flex-1 text-body">{s.label}</span>
                    {s.done ? <span className="sr-only">selesai</span> : <ChevronRight aria-hidden="true" className="size-4" />}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <section aria-labelledby="ringkas" className="grid grid-cols-2 gap-3">
            <h2 id="ringkas" className="sr-only">
              Ringkasan belanja
            </h2>
            <StatCard label="Total belanja" value={formatRupiah(home.stats.spent)} />
            <StatCard label="Pesanan selesai" value={String(home.stats.completed)} />
            <StatCard label="Semua pesanan" value={String(home.stats.orders)} />
            <StatCard label="Keamanan" value="2FA aktif" icon={ShieldCheck} />
          </section>
        )}
      </div>

      <nav aria-label="Aksi cepat">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ACTIONS.map((a) => (
            <li key={a.href}>
              <Link
                href={a.href}
                className="group flex h-full items-center gap-3 rounded-lg border border-border bg-card p-3 transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-kartu motion-reduce:transition-none"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-secondary text-primary">
                  <a.icon aria-hidden="true" className="size-5" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-label group-hover:text-primary">{a.label}</span>
                  <span className="truncate text-caption text-muted-foreground">{a.hint}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {home.activeOrders.length ? (
        <section aria-labelledby="proses" className="flex flex-col gap-2">
          <h2 id="proses" className="text-h3">
            Sedang diproses
          </h2>
          <ul className="flex flex-col gap-2">
            {home.activeOrders.map((o) => (
              <li key={o.orderNumber}>
                <Link
                  href={`/dashboard/pesanan/${o.orderNumber}`}
                  className="flex items-center gap-3 rounded-lg border border-primary/30 bg-secondary/40 p-3 transition-colors hover:bg-secondary"
                >
                  <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-label">
                      {o.items[0] ? presentName(o.items[0].productName).title : o.orderNumber}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      Biasanya selesai dalam hitungan detik–menit. Data muncul otomatis di halaman pesanan.
                    </span>
                  </span>
                  <OrderStatusBadge status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section aria-labelledby="terbaru" className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <h2 id="terbaru" className="text-h3">
              Pesanan terbaru
            </h2>
            {home.stats.orders > home.recentOrders.length ? (
              <Link href="/dashboard/pesanan" className="text-label text-primary hover:underline">
                Semua ({home.stats.orders})
              </Link>
            ) : null}
          </div>
          {home.recentOrders.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {home.recentOrders.map((o) => {
                const item = o.items[0];
                return (
                  <li key={o.orderNumber}>
                    <Link
                      href={`/dashboard/pesanan/${o.orderNumber}`}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/50"
                    >
                      <ProductLogo category={item?.product.category?.name} name={item?.productName} size="sm" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-label">
                          {item ? presentName(item.productName).title : o.orderNumber}
                          {item && item.quantity > 1 ? ` ×${item.quantity}` : ""}
                        </span>
                        <span className="text-caption text-muted-foreground">
                          {formatRupiah(o.totalAmount)} · {formatDateTimeWib(o.createdAt)}
                        </span>
                        <span className="mt-1 sm:hidden">
                          <OrderStatusBadge status={o.status} />
                        </span>
                      </span>
                      <span className="hidden sm:inline-flex">
                        <OrderStatusBadge status={o.status} />
                      </span>
                      <ChevronRight aria-hidden="true" className="hidden size-4 text-muted-foreground sm:block" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-border bg-card p-6">
              <p className="text-body">Belum ada pesanan. Isi saldo dulu, lalu pilih produk di katalog.</p>
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href="/produk">Lihat katalog</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/dashboard/deposit">Isi saldo</Link>
                </Button>
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="aktivitas" className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <h2 id="aktivitas" className="text-h3">
              Aktivitas saldo
            </h2>
            <Link href="/dashboard/wallet" className="text-label text-primary hover:underline">
              Mutasi
            </Link>
          </div>
          {home.recentTx.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
              {home.recentTx.map((t) => {
                const credit = t.direction === "CREDIT";
                return (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full",
                        credit ? "bg-secondary text-primary" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {credit ? (
                        <ArrowDownLeft aria-hidden="true" className="size-4" />
                      ) : (
                        <ArrowUpRight aria-hidden="true" className="size-4" />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-label">{TX_LABEL[t.type]}</span>
                      <span className="text-caption text-muted-foreground">{formatDateTimeWib(t.createdAt)}</span>
                    </span>
                    <span className={cn("text-label tabular-nums", credit ? "text-success" : "text-foreground")}>
                      {credit ? "+" : "−"}
                      {formatRupiah(t.amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="flex items-center gap-2 rounded-lg border border-dashed border-border bg-card p-4 text-caption text-muted-foreground">
              <Clock aria-hidden="true" className="size-4" /> Belum ada transaksi saldo.
            </p>
          )}
        </section>
      </div>

      {home.recommendations.length ? (
        <section aria-labelledby="rekomendasi" className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <h2 id="rekomendasi" className="text-h3">
              {home.milestones.firstOrder ? "Mungkin kamu suka" : "Paling banyak dibeli"}
            </h2>
            <Link href="/produk" className="text-label text-primary hover:underline">
              Lihat katalog
            </Link>
          </div>
          <ProductGrid products={home.recommendations} />
        </section>
      ) : null}
    </div>
  );
}

function StatCard({ label, value, icon: Icon }: { label: string; value: string; icon?: typeof ShieldCheck }) {
  return (
    <div className="flex flex-col justify-between gap-1 rounded-lg border border-border bg-card p-4">
      <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
        {Icon ? <Icon aria-hidden="true" className="size-4 text-primary" /> : null}
        {label}
      </p>
      <p className="text-h3 tabular-nums">{value}</p>
    </div>
  );
}

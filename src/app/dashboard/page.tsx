import { Check, ChevronRight, Loader2, QrCode } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MemberCard } from "@/components/account/member-card";
import { PageSkeleton } from "@/components/account/app-shell";
import { ProductGrid } from "@/components/catalog/product-card";
import { ProductLogo } from "@/components/catalog/product-logo";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Button } from "@/components/ui/button";
import { activeDiscountBps } from "@/server/account/loyalty";
import { getCustomerHome } from "@/server/account/home";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { TX_LABEL } from "@/server/wallet/labels";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { formatPercentBps, toLevelDto } from "@/shared/loyalty";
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

async function DashboardContent() {
  const user = await requireUser("/dashboard");
  const home = await getCustomerHome(user.id);
  const first = user.name?.trim().split(/\s+/)[0] || user.email.split("@")[0]!;
  const { loyalty } = home;
  const discountBps = activeDiscountBps(loyalty);

  const steps = [
    { done: home.milestones.firstDeposit, label: "Isi saldo pertama", href: "/dashboard/deposit" },
    { done: home.milestones.firstOrder, label: "Beli produk pertama", href: "/produk" },
    { done: user.twoFactorEnabled, label: "Aktifkan 2FA", href: "/dashboard/security" },
  ];
  const pending = steps.filter((s) => !s.done);

  return (
    <div className="flex flex-col gap-10">
      {/* Meja kasir: saldo di kiri, kartu langganan di atasnya di kanan. */}
      <section aria-labelledby="sapaan" className="relative overflow-hidden rounded-2xl bg-hijau-kedai text-putih">
        <div aria-hidden="true" className="motif-tenda absolute inset-x-0 top-0 h-5 opacity-25 [--tenda-size:44px]" />
        <div className="grid grid-cols-1 gap-8 px-5 pb-6 pt-10 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center lg:pb-10 lg:pt-12">
          <div className="flex flex-col gap-6">
            <h1 id="sapaan" className="text-h2 sm:text-h1">
              Halo, {first}
            </h1>
            <div>
              <p className="text-caption text-putih/75">Saldo kamu</p>
              <p className="text-display tabular-nums">{formatRupiah(home.balance)}</p>
              {home.walletFrozen ? (
                <p className="text-caption text-kunyit">Saldo sedang dibekukan. Hubungi kami lewat tiket bantuan.</p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-caption text-putih/75">Isi saldo lewat QRIS</p>
              <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
                {TOPUP.map((n) => (
                  <Link
                    key={n}
                    href={`/dashboard/deposit?nominal=${n}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-md border border-putih/30 px-3 text-label tabular-nums transition-colors hover:border-kunyit hover:text-kunyit sm:px-4"
                  >
                    {formatRupiah(BigInt(n))}
                  </Link>
                ))}
                <Button asChild size="lg" variant="accent" className="col-span-3 sm:col-auto">
                  <Link href="/dashboard/deposit">Nominal lain</Link>
                </Button>
              </div>
            </div>
            <dl className="grid grid-cols-3 gap-4 border-t border-putih/15 pt-4">
              <div>
                <dt className="text-caption text-putih/70">Hemat dari level</dt>
                <dd className="text-label tabular-nums text-kunyit">{formatRupiah(home.stats.saved)}</dd>
              </div>
              <div>
                <dt className="text-caption text-putih/70">Pesanan selesai</dt>
                <dd className="text-label tabular-nums">{home.stats.completed}</dd>
              </div>
              <div>
                <dt className="text-caption text-putih/70">Riwayat</dt>
                <dd>
                  <Link href="/dashboard/wallet" className="text-label underline-offset-4 hover:underline">
                    Mutasi saldo
                  </Link>
                </dd>
              </div>
            </dl>
          </div>

          <MemberCard
            className="lg:-rotate-2"
            holder={first}
            spent={loyalty.spent.toString()}
            level={loyalty.current.level}
            levels={toLevelDto(loyalty.levels)}
            progress={loyalty.progress}
            enabled={loyalty.enabled}
          />
        </div>
      </section>

      {home.openDeposit ? (
        <Link
          href={`/dashboard/deposit/${home.openDeposit.id}`}
          className="-mt-4 flex items-center gap-3 rounded-lg border-2 border-kunyit bg-kunyit-muda p-4 transition-colors hover:bg-kunyit/30"
        >
          <QrCode aria-hidden="true" className="size-6 shrink-0 text-tinta" />
          <span className="flex-1">
            <span className="block text-label">Pembayaran QRIS belum selesai</span>
            <span className="text-caption text-muted-foreground">
              Bayar tepat {formatRupiah(home.openDeposit.amount)}
              {home.openDeposit.expiresAt ? ` sebelum ${formatDateTimeWib(home.openDeposit.expiresAt)}` : ""}.
            </span>
          </span>
          <span className="text-label text-primary">Lanjutkan</span>
        </Link>
      ) : null}

      {pending.length ? (
        <nav aria-label="Langkah yang belum selesai" className="-mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-label text-muted-foreground">Belum selesai:</span>
          {steps.map((s) =>
            s.done ? (
              <span key={s.label} className="inline-flex min-h-11 items-center gap-1.5 px-2 text-body text-muted-foreground">
                <Check aria-hidden="true" className="size-4 text-primary" />
                {s.label}
                <span className="sr-only">(selesai)</span>
              </span>
            ) : (
              <Link
                key={s.label}
                href={s.href}
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-card pl-4 pr-3 text-label transition-colors hover:border-primary hover:text-primary"
              >
                {s.label}
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            ),
          )}
        </nav>
      ) : null}

      {home.activeOrders.length ? (
        <section aria-labelledby="proses" className="flex flex-col gap-3">
          <h2 id="proses" className="text-h3">
            Sedang berjalan
          </h2>
          <ul className="flex flex-col gap-2">
            {home.activeOrders.map((o) => {
              const unpaid = o.status === "PENDING_PAYMENT";
              return (
                <li key={o.orderNumber}>
                  <Link
                    href={`/dashboard/pesanan/${o.orderNumber}`}
                    className={cn(
                      "flex items-center gap-3 rounded-lg border-l-4 bg-card p-4 transition-colors hover:bg-secondary/50",
                      unpaid ? "border-kunyit" : "border-primary",
                    )}
                  >
                    {unpaid ? (
                      <QrCode aria-hidden="true" className="size-5 shrink-0 text-tinta" />
                    ) : (
                      <Loader2
                        aria-hidden="true"
                        className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                      />
                    )}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-label">
                        {o.items[0] ? presentName(o.items[0].productName).title : o.orderNumber}
                      </span>
                      <span className="text-caption text-muted-foreground">
                        {unpaid
                          ? "Menunggu pembayaran QRIS. Buka untuk melihat kode QR."
                          : "Data akun muncul di halaman pesanan begitu penyedia selesai."}
                      </span>
                    </span>
                    <OrderStatusBadge status={o.status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {home.rebuy.length ? (
        <section aria-labelledby="beli-lagi" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="beli-lagi" className="text-h3">
              Beli lagi
            </h2>
            {discountBps > 0 ? (
              <p className="text-caption text-muted-foreground">
                Sudah termasuk diskon {formatPercentBps(discountBps)} level {loyalty.current.name}
              </p>
            ) : null}
          </div>
          <ProductGrid products={home.rebuy} levelPrices={home.levelPrices} layout="rail" />
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <section aria-labelledby="terbaru" className="flex flex-col gap-4 lg:col-span-8">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="terbaru" className="text-h3">
              Pesanan terbaru
            </h2>
            {home.stats.orders > home.recentOrders.length ? (
              <Link href="/dashboard/pesanan" className="text-label text-primary hover:underline">
                Semua {home.stats.orders} pesanan
              </Link>
            ) : null}
          </div>
          {home.recentOrders.length ? (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {home.recentOrders.map((o) => {
                const item = o.items[0];
                return (
                  <li key={o.orderNumber} className="kd-tiket-bayang">
                    <Link
                      href={`/dashboard/pesanan/${o.orderNumber}`}
                      className="kd-tiket group flex h-full bg-card transition-colors hover:bg-secondary/60"
                    >
                      <span className="grid w-[4.5rem] shrink-0 place-items-center border-r-2 border-dashed border-garis py-4">
                        <ProductLogo category={item?.product.category?.name} name={item?.productName} size="sm" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1 p-4">
                        <span className="truncate text-label group-hover:text-primary">
                          {item ? presentName(item.productName).title : o.orderNumber}
                          {item && item.quantity > 1 ? ` ×${item.quantity}` : ""}
                        </span>
                        <span className="text-caption text-muted-foreground">{formatDateTimeWib(o.createdAt)}</span>
                        <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                          <span className="text-label tabular-nums">{formatRupiah(o.totalAmount)}</span>
                          <OrderStatusBadge status={o.status} />
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-border p-6">
              <p className="text-body">Belum ada pesanan. Pilih produk di katalog, bayar pakai saldo atau QRIS.</p>
              <Button asChild variant="outline">
                <Link href="/produk">Buka katalog</Link>
              </Button>
            </div>
          )}
        </section>

        <section aria-labelledby="aktivitas" className="flex flex-col gap-4 lg:col-span-4">
          <h2 id="aktivitas" className="text-h3">
            Aktivitas saldo
          </h2>
          {home.recentTx.length ? (
            <ul className="divide-y divide-border rounded-lg bg-card px-4">
              {home.recentTx.map((t) => {
                const credit = t.direction === "CREDIT";
                return (
                  <li key={t.id} className="flex items-baseline justify-between gap-3 py-3">
                    <span className="flex min-w-0 flex-col">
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
            <p className="rounded-lg border border-dashed border-border p-6 text-body text-muted-foreground">
              Belum ada transaksi. Isi saldo, atau bayar langsung dengan QRIS saat checkout.
            </p>
          )}
        </section>
      </div>

      {home.recommendations.length ? (
        <section aria-labelledby="rekomendasi" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="rekomendasi" className="text-h3">
              {home.milestones.firstOrder ? "Mungkin kamu suka" : "Paling banyak dibeli"}
            </h2>
            <Link href="/produk" className="text-label text-primary hover:underline">
              Buka katalog
            </Link>
          </div>
          <ProductGrid products={home.recommendations} levelPrices={home.levelPrices} />
        </section>
      ) : null}
    </div>
  );
}

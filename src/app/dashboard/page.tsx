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
    <div className="flex flex-col gap-8">
      <h1 className="text-h1">Halo, {first}</h1>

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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <MemberCard
            holder={first}
            spent={loyalty.spent.toString()}
            level={loyalty.current.level}
            levels={toLevelDto(loyalty.levels)}
            progress={loyalty.progress}
            enabled={loyalty.enabled}
          />
        </div>

        <section
          aria-labelledby="saldo"
          className="flex flex-col justify-between gap-6 rounded-xl border border-border bg-card p-5 sm:p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="saldo" className="text-label text-muted-foreground">
                Saldo
              </h2>
              <Link href="/dashboard/wallet" className="text-label text-primary hover:underline">
                Mutasi
              </Link>
            </div>
            <p className="mt-1 text-display tabular-nums">{formatRupiah(home.balance)}</p>
            <p className="text-caption text-muted-foreground">
              {home.walletFrozen
                ? "Saldo sedang dibekukan. Hubungi kami lewat tiket bantuan."
                : "Dipakai untuk belanja di Kedai Digi, tidak bisa dicairkan."}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-caption text-muted-foreground">Isi saldo lewat QRIS</p>
            <div className="grid grid-cols-3 gap-2">
              {TOPUP.map((n) => (
                <Link
                  key={n}
                  href={`/dashboard/deposit?nominal=${n}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-border text-label tabular-nums transition-colors hover:border-primary hover:text-primary"
                >
                  {formatRupiah(BigInt(n))}
                </Link>
              ))}
            </div>
            <Button asChild size="lg">
              <Link href="/dashboard/deposit">Isi nominal lain</Link>
            </Button>
          </div>
        </section>
      </div>

      {pending.length ? (
        <section aria-labelledby="langkah" className="flex flex-col gap-3">
          <h2 id="langkah" className="text-h3">
            Belum selesai
          </h2>
          <ul className="flex flex-wrap gap-2">
            {steps.map((s) => (
              <li key={s.label}>
                {s.done ? (
                  <span className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-body text-muted-foreground">
                    <Check aria-hidden="true" className="size-4 text-primary" />
                    {s.label}
                    <span className="sr-only">(selesai)</span>
                  </span>
                ) : (
                  <Link
                    href={s.href}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card pl-4 pr-3 text-label transition-colors hover:border-primary hover:text-primary"
                  >
                    {s.label}
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {home.activeOrders.length ? (
        <section aria-labelledby="proses" className="flex flex-col gap-3">
          <h2 id="proses" className="text-h3">
            Sedang diproses
          </h2>
          <ul className="flex flex-col gap-2">
            {home.activeOrders.map((o) => (
              <li key={o.orderNumber}>
                <Link
                  href={`/dashboard/pesanan/${o.orderNumber}`}
                  className="flex items-center gap-3 rounded-lg border-l-4 border-primary bg-card p-4 transition-colors hover:bg-secondary/50"
                >
                  <Loader2
                    aria-hidden="true"
                    className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-label">
                      {o.items[0] ? presentName(o.items[0].productName).title : o.orderNumber}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      Data akun muncul di halaman pesanan begitu penyedia selesai.
                    </span>
                  </span>
                  <OrderStatusBadge status={o.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section aria-labelledby="terbaru" className="flex flex-col gap-3 lg:col-span-7">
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
            <ul className="divide-y divide-border border-y border-border">
              {home.recentOrders.map((o) => {
                const item = o.items[0];
                return (
                  <li key={o.orderNumber}>
                    <Link
                      href={`/dashboard/pesanan/${o.orderNumber}`}
                      className="flex items-center gap-3 py-3 transition-colors hover:bg-secondary/40 sm:px-2"
                    >
                      <ProductLogo category={item?.product.category?.name} name={item?.productName} size="sm" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-label">
                          {item ? presentName(item.productName).title : o.orderNumber}
                          {item && item.quantity > 1 ? ` ×${item.quantity}` : ""}
                        </span>
                        <span className="text-caption text-muted-foreground">{formatDateTimeWib(o.createdAt)}</span>
                        <span className="mt-1 sm:hidden">
                          <OrderStatusBadge status={o.status} />
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="text-label tabular-nums">{formatRupiah(o.totalAmount)}</span>
                        <span className="hidden sm:inline-flex">
                          <OrderStatusBadge status={o.status} />
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-start gap-3 border-y border-border py-6">
              <p className="text-body">Belum ada pesanan. Pilih produk di katalog, bayar pakai saldo.</p>
              <Button asChild variant="outline">
                <Link href="/produk">Buka katalog</Link>
              </Button>
            </div>
          )}
        </section>

        <section aria-labelledby="aktivitas" className="flex flex-col gap-3 lg:col-span-5">
          <h2 id="aktivitas" className="text-h3">
            Aktivitas saldo
          </h2>
          {home.recentTx.length ? (
            <ul className="divide-y divide-border border-y border-border">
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
            <p className="border-y border-border py-6 text-body text-muted-foreground">
              Belum ada transaksi. Isi saldo pertama untuk mulai belanja.
            </p>
          )}
        </section>
      </div>

      {home.recommendations.length ? (
        <section aria-labelledby="rekomendasi" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 id="rekomendasi" className="text-h3">
                {home.milestones.firstOrder ? "Mungkin kamu suka" : "Paling banyak dibeli"}
              </h2>
              {discountBps > 0 && home.levelPrices.size ? (
                <p className="text-caption text-muted-foreground">
                  Harga sudah termasuk diskon {formatPercentBps(discountBps)} level {loyalty.current.name}.
                </p>
              ) : null}
            </div>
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

import {
  ArrowDownToLine,
  ChevronRight,
  LifeBuoy,
  ReceiptText,
  ShieldCheck,
  Store,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { OrderStatusBadge } from "@/components/orders/status-badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { listUserOrders } from "@/server/orders/queries";
import { getWalletBalance } from "@/server/wallet/queries";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}

const ACTIONS = [
  { href: "/dashboard/deposit", label: "Isi saldo", hint: "QRIS, masuk otomatis", icon: ArrowDownToLine },
  { href: "/produk", label: "Belanja", hint: "Lihat katalog", icon: Store },
  { href: "/dashboard/pesanan", label: "Pesanan", hint: "Buka data akun", icon: ReceiptText },
  { href: "/dashboard/bantuan", label: "Bantuan", hint: "Buat tiket", icon: LifeBuoy },
];

async function DashboardContent() {
  const user = await requireUser("/dashboard");
  const [wallet, orders] = await Promise.all([getWalletBalance(user.id), listUserOrders(user.id, 1)]);
  const balance = wallet?.balance ?? 0n;
  const recent = orders.items.slice(0, 5);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-h1">Halo, {user.name?.split(" ")[0] ?? "kamu"}!</h1>
        <p className="text-body text-muted-foreground">Mau belanja apa hari ini?</p>
      </div>

      <section
        aria-labelledby="saldo"
        className="motif-piksel relative overflow-hidden rounded-xl bg-hijau-kedai p-6 text-putih shadow-angkat"
      >
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p id="saldo" className="flex items-center gap-2 text-label text-putih/85">
              <Wallet aria-hidden="true" className="size-5" /> Saldo Kedai Digi
            </p>
            <p className="text-display tabular-nums">{formatRupiah(balance)}</p>
            <p className="text-caption text-putih/75">
              Hanya untuk belanja di Kedai Digi, tidak dapat dicairkan.{" "}
              <Link href="/dashboard/wallet" className="underline">
                Lihat mutasi
              </Link>
            </p>
          </div>
          <Button asChild size="lg" variant="accent">
            <Link href="/dashboard/deposit">
              <ArrowDownToLine aria-hidden="true" /> Isi saldo
            </Link>
          </Button>
        </div>
      </section>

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

      <section aria-labelledby="terbaru" className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 id="terbaru" className="text-h3">
            Pesanan terbaru
          </h2>
          {orders.total > recent.length ? (
            <Link href="/dashboard/pesanan" className="text-label text-primary hover:underline">
              Semua pesanan ({orders.total})
            </Link>
          ) : null}
        </div>
        {recent.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {recent.map((o) => (
              <li key={o.orderNumber}>
                <Link
                  href={`/dashboard/pesanan/${o.orderNumber}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/50"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-label">
                      {o.items[0] ? presentName(o.items[0].productName).title : o.orderNumber}
                      {o.items[0] && o.items[0].quantity > 1 ? ` ×${o.items[0].quantity}` : ""}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      <span className="font-mono">{o.orderNumber}</span> · {formatDateTimeWib(o.createdAt)}
                    </span>
                  </span>
                  <span className="hidden text-label tabular-nums sm:block">
                    {formatRupiah(o.totalAmount)}
                  </span>
                  <OrderStatusBadge status={o.status} />
                  <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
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

      {!user.twoFactorEnabled ? (
        <Link
          href="/dashboard/security"
          className="flex items-center gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-secondary/50"
        >
          <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <span className="flex-1 text-body">
            <span className="text-label">Aktifkan 2FA</span>
            <span className="block text-caption text-muted-foreground">
              Lapisan keamanan tambahan dengan kode dari aplikasi authenticator saat login.
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
        </Link>
      ) : null}
    </div>
  );
}

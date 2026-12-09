import {
  Activity,
  BarChart3,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  Package,
  QrCode,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  Tags,
  Users,
  Wallet,
  ArrowDownToLine,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { CloseOnNavigate } from "@/components/account/close-on-navigate";
import { NavLink } from "@/components/account/nav-link";
import { Logo } from "@/components/brand/logo";
import { getAdminNavCounts } from "@/server/admin/nav-counts";
import { can, ROLE_LABELS, type Permission, type Role } from "@/server/auth/permissions";
import { getCurrentUser } from "@/server/auth/session";

type Item = { href: string; label: string; icon: LucideIcon; permission?: Permission };

/**
 * Menu admin dikelompokkan per pekerjaan (pola app shell: sidebar + konten). Menu yang tidak
 * boleh dibuka role tidak ditampilkan; izin tetap dicek ulang di setiap halaman.
 */
const GROUPS: Array<{ title: string; items: Item[] }> = [
  {
    title: "Utama",
    items: [
      { href: "/admin", label: "Ringkasan", icon: LayoutDashboard },
      { href: "/admin/hypercare", label: "Hypercare", icon: Activity, permission: "reports.finance.view" },
    ],
  },
  {
    title: "Operasional",
    items: [
      { href: "/admin/pesanan", label: "Pesanan", icon: ReceiptText, permission: "orders.view" },
      { href: "/admin/deposits", label: "Deposit", icon: ArrowDownToLine, permission: "deposits.review" },
      { href: "/admin/tiket", label: "Tiket", icon: MessagesSquare, permission: "tickets.handle" },
      { href: "/admin/pelanggan", label: "Pelanggan", icon: Users, permission: "customers.view" },
    ],
  },
  {
    title: "Katalog",
    items: [
      { href: "/admin/produk", label: "Produk", icon: Package, permission: "catalog.manage" },
      { href: "/admin/kategori", label: "Kategori & harga", icon: Tags, permission: "pricing.manage" },
      { href: "/admin/konten", label: "Blog & FAQ", icon: FileText, permission: "content.manage" },
    ],
  },
  {
    title: "Keuangan",
    items: [
      { href: "/admin/wallet", label: "Wallet", icon: Wallet },
      { href: "/admin/pembayaran", label: "Pembayaran", icon: QrCode, permission: "deposits.review" },
      { href: "/admin/laporan", label: "Laporan", icon: BarChart3, permission: "reports.finance.view" },
    ],
  },
  {
    title: "Sistem",
    items: [
      { href: "/admin/log", label: "Log", icon: ScrollText, permission: "logs.view" },
      { href: "/admin/pengaturan", label: "Pengaturan", icon: Settings, permission: "payments.configure" },
      { href: "/admin/security", label: "Keamanan akun", icon: ShieldCheck },
    ],
  },
];

const badge = (n: number) => (n > 99 ? "99+" : String(n));

async function SideNav() {
  await connection();
  const user = await getCurrentUser().catch(() => null);
  const role = (user?.role ?? "SUPPORT") as Role;
  const counts = user ? await getAdminNavCounts(role).catch(() => ({}) as Record<string, number>) : {};
  return (
    <>
      <nav aria-label="Menu admin" className="flex flex-col gap-5">
        {GROUPS.map((g) => {
          const items = g.items.filter((i) => !i.permission || can(role, i.permission));
          if (!items.length) return null;
          return (
            <div key={g.title} className="flex flex-col gap-1">
              <p className="px-3 text-caption font-semibold text-muted-foreground">{g.title}</p>
              <ul className="flex flex-col gap-0.5">
                {items.map((i) => {
                  const n = counts[i.href] ?? 0;
                  return (
                    <li key={i.href}>
                      <NavLink href={i.href} root="/admin" variant="side">
                        <i.icon aria-hidden="true" className="size-4 shrink-0" />
                        <span className="flex-1">{i.label}</span>
                        {n > 0 ? (
                          <span
                            className="min-w-6 rounded-full bg-kunyit px-1.5 text-center text-caption font-bold text-tinta tabular-nums"
                            aria-label={`${n} perlu ditindaklanjuti`}
                          >
                            {badge(n)}
                          </span>
                        ) : null}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      {user ? (
        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
          <p className="px-3 text-caption text-muted-foreground">
            <span className="block truncate font-medium text-foreground">{user.email}</span>
            {ROLE_LABELS[role]}
          </p>
          <Link
            href="/"
            target="_blank"
            className="flex min-h-10 items-center gap-3 rounded-md px-3 text-label text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ExternalLink aria-hidden="true" className="size-4" /> Lihat toko
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-label text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <LogOut aria-hidden="true" className="size-4" /> Keluar
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}

function NavSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-md bg-muted" />
      ))}
    </div>
  );
}

/** Kerangka admin: sidebar tetap di desktop, menu lipat di ponsel. */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col lg:flex-row">
      {/* Ponsel & tablet: bilah atas + menu lipat (tanpa JavaScript). */}
      <header className="sticky top-0 z-30 border-b border-border bg-card lg:hidden">
        <CloseOnNavigate className="group">
          <summary className="flex h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <Logo height={24} />
              <span className="rounded-sm bg-tinta px-2 py-0.5 text-caption text-putih">Admin</span>
            </span>
            <span className="flex min-h-11 items-center gap-2 rounded-md px-3 text-label">
              <Menu aria-hidden="true" className="size-5" /> Menu
            </span>
          </summary>
          <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto border-t border-border p-4">
            <Suspense fallback={<NavSkeleton />}>
              <SideNav />
            </Suspense>
          </div>
        </CloseOnNavigate>
      </header>

      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r border-border bg-card px-3 py-5 lg:flex">
        <Link href="/admin" className="flex items-center gap-2 rounded-md px-3" aria-label="Kedai Digi Admin">
          <Logo height={26} />
          <span className="rounded-sm bg-tinta px-2 py-0.5 text-caption text-putih">Admin</span>
        </Link>
        <Suspense fallback={<NavSkeleton />}>
          <SideNav />
        </Suspense>
      </aside>

      <main id="konten" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}

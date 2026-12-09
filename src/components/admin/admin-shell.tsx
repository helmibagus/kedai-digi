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
  X,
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
  const initial = (user?.name || user?.email || "A").trim().charAt(0).toUpperCase();
  return (
    <>
      <nav aria-label="Menu admin" className="kd-rail flex flex-col gap-4">
        {GROUPS.map((g) => {
          const items = g.items.filter((i) => !i.permission || can(role, i.permission));
          if (!items.length) return null;
          return (
            <div key={g.title} className="flex flex-col gap-1">
              <p className="px-3 text-caption text-krem/50">{g.title}</p>
              <ul className="flex flex-col gap-0.5">
                {items.map((i) => {
                  const n = counts[i.href] ?? 0;
                  return (
                    <li key={i.href}>
                      <NavLink href={i.href} root="/admin" variant="rail">
                        <i.icon aria-hidden="true" className="size-[18px] shrink-0" />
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
        <div className="mt-auto flex items-center gap-2.5 rounded-xl bg-putih/[0.07] p-2.5">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-kunyit text-label font-bold text-tinta"
          >
            {initial}
          </span>
          <p className="min-w-0 flex-1 text-caption leading-tight">
            <span className="block truncate font-semibold text-putih">{user.name || user.email}</span>
            <span className="text-krem/60">{ROLE_LABELS[role]}</span>
          </p>
          <Link
            href="/"
            target="_blank"
            title="Lihat toko"
            className="grid size-8 shrink-0 place-items-center rounded-md text-krem/80 hover:bg-putih/15 hover:text-putih focus-visible:outline-2 focus-visible:outline-kunyit"
          >
            <ExternalLink aria-hidden="true" className="size-4" />
            <span className="sr-only">Lihat toko</span>
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              title="Keluar"
              className="grid size-8 cursor-pointer place-items-center rounded-md text-krem/80 hover:bg-putih/15 hover:text-putih focus-visible:outline-2 focus-visible:outline-kunyit"
            >
              <LogOut aria-hidden="true" className="size-4" />
              <span className="sr-only">Keluar</span>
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
        <div key={i} className="h-9 animate-pulse rounded-md bg-putih/10" />
      ))}
    </div>
  );
}

function AdminTag() {
  return (
    <span className="rounded-md bg-kunyit px-1.5 py-0.5 text-caption font-bold leading-none text-tinta">
      Admin
    </span>
  );
}

/** Kerangka admin: rel hijau tua di desktop (menu aktif menyambung ke area kerja), menu lipat di ponsel. */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-krem lg:flex-row">
      {/* Ponsel & tablet: bilah atas hijau + menu lipat (tanpa JavaScript). */}
      <header className="sticky top-0 z-30 lg:hidden">
        <CloseOnNavigate className="group bg-hijau-tua text-krem">
          <summary className="flex h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <Logo variant="reverse" height={24} />
              <AdminTag />
            </span>
            <span className="flex min-h-10 items-center gap-2 rounded-full bg-putih/10 px-3.5 text-label font-medium group-open:bg-krem group-open:text-hijau-tua">
              <Menu aria-hidden="true" className="size-4 group-open:hidden" />
              <X aria-hidden="true" className="hidden size-4 group-open:block" />
              <span className="group-open:hidden">Menu</span>
              <span className="hidden group-open:inline">Tutup</span>
            </span>
          </summary>
          <div className="flex max-h-[calc(100svh-3.5rem)] flex-col gap-5 overflow-y-auto border-t border-putih/10 px-3 pt-4 pb-5">
            <Suspense fallback={<NavSkeleton />}>
              <SideNav />
            </Suspense>
          </div>
        </CloseOnNavigate>
        <div aria-hidden="true" className="kd-tenda-tepi [--tepi:var(--kd-hijau-tua)]" />
      </header>

      <div className="hidden w-64 shrink-0 bg-hijau-tua lg:block">
        <aside className="sticky top-0 flex h-svh flex-col gap-5 overflow-y-auto px-3 py-4 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.2)_transparent]">
          <Link
            href="/admin"
            className="flex items-center gap-2 rounded-md px-3 focus-visible:outline-2 focus-visible:outline-kunyit"
            aria-label="Kedai Digi Admin"
          >
            <Logo variant="reverse" height={26} />
            <AdminTag />
          </Link>
          <Suspense fallback={<NavSkeleton />}>
            <SideNav />
          </Suspense>
        </aside>
      </div>

      <main id="konten" className="min-w-0 flex-1 px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:py-9">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}

import { LogOut, Plus, ShieldCheck, Store, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { Logo } from "@/components/brand/logo";
import { getUserLoyalty } from "@/server/account/loyalty";
import { getCurrentUser } from "@/server/auth/session";
import { getWalletBalance } from "@/server/wallet/queries";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps } from "@/shared/loyalty";
import { CloseOnNavigate } from "./close-on-navigate";
import { NavLink } from "./nav-link";

type NavItem = { href: string; label: string; icon?: LucideIcon };

/**
 * Kerangka halaman akun pelanggan. Atas: "tenda" hijau berisi logo, saldo (+ isi), cap level,
 * dan menu akun; tepi bawahnya bergerigi seperti tenda kedai di beranda. Bawah: tab berbentuk
 * pil di lintasan krem.
 */
export function AppShell({ nav, children }: { area?: "customer"; nav: NavItem[]; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header>
        <div className="bg-hijau-kedai text-putih">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
            <Link
              href="/dashboard"
              aria-label="Kedai Digi, ke ringkasan akun"
              className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-kunyit"
            >
              <Logo variant="reverse" height={28} className="hidden sm:block" />
              <Logo variant="mark-reverse" height={32} className="sm:hidden" />
            </Link>
            <Suspense fallback={<AccountBarSkeleton />}>
              <AccountBar />
            </Suspense>
          </div>
        </div>
        <div aria-hidden="true" className="kd-tenda-tepi" />
        <nav aria-label="Navigasi akun" className="mx-auto w-full max-w-6xl px-4 pt-3">
          <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
            <Suspense fallback={<Tabs nav={nav} />}>
              <Tabs nav={nav} active />
            </Suspense>
          </div>
        </nav>
      </header>
      <main id="konten" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
    </div>
  );
}

/** Saldo, level, dan menu akun pembeli yang sedang login (dirender saat request). */
async function AccountBar() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return null;
  const [wallet, loyalty] = await Promise.all([
    getWalletBalance(user.id).catch(() => null),
    getUserLoyalty(user.id).catch(() => null),
  ]);
  const name = user.name?.trim() || user.email.split("@")[0]!;
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "?";
  const level = loyalty?.current;

  return (
    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
      {wallet ? (
        <div className="flex items-center rounded-full bg-putih/10 ring-1 ring-putih/15">
          <Link
            href="/dashboard/wallet"
            className="flex min-h-10 items-center gap-1.5 rounded-l-full py-1 pl-3.5 pr-2.5 transition-colors hover:bg-putih/10"
          >
            <span className="hidden text-caption text-putih/70 sm:inline">Saldo</span>
            <span className="text-label tabular-nums">{formatRupiah(wallet.balance)}</span>
          </Link>
          <Link
            href="/dashboard/deposit"
            aria-label="Isi saldo"
            className="m-1 grid size-8 place-items-center rounded-full bg-kunyit text-tinta transition-transform hover:scale-105 motion-reduce:hover:scale-100"
          >
            <Plus aria-hidden="true" className="size-4" strokeWidth={3} />
          </Link>
        </div>
      ) : null}

      {level ? (
        <Link
          href="/dashboard"
          title={
            level.level > 0
              ? `Level ${level.level} ${level.name}, diskon ${formatPercentBps(level.discountBps)}`
              : "Pembeli baru"
          }
          className="hidden items-center gap-2 rounded-full py-1 pl-1 pr-3 transition-colors hover:bg-putih/10 md:flex"
        >
          <span
            className={
              level.level > 0
                ? "grid size-8 place-items-center rounded-full bg-kunyit text-label font-extrabold text-tinta shadow-[inset_0_0_0_2px_rgb(0_0_0/0.12)]"
                : "grid size-8 place-items-center rounded-full border-2 border-dashed border-putih/40 text-label font-extrabold text-putih/70"
            }
          >
            <span className={level.level > 0 ? "-rotate-12" : undefined}>{level.level}</span>
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-label">{level.name}</span>
            <span className="text-caption text-putih/70">
              {level.level > 0 ? `diskon ${formatPercentBps(level.discountBps)}` : "belum ada diskon"}
            </span>
          </span>
        </Link>
      ) : null}

      <CloseOnNavigate className="group relative">
        <summary
          aria-label={`Menu akun ${name}`}
          className="grid size-10 cursor-pointer list-none place-items-center rounded-full bg-krem text-label font-extrabold text-hijau-kedai ring-2 ring-transparent transition-shadow marker:hidden hover:ring-kunyit group-open:ring-kunyit [&::-webkit-details-marker]:hidden"
        >
          {initials}
        </summary>
        <div className="absolute right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl bg-card text-foreground shadow-angkat ring-1 ring-black/5">
          <div className="border-b border-border px-4 py-3">
            <p className="truncate text-label">{name}</p>
            <p className="truncate text-caption text-muted-foreground">{user.email}</p>
            {level ? (
              <p className="mt-1 text-caption text-muted-foreground md:hidden">
                {level.level > 0
                  ? `Level ${level.level} ${level.name}, diskon ${formatPercentBps(level.discountBps)}`
                  : "Pembeli baru"}
              </p>
            ) : null}
          </div>
          <ul className="py-1">
            <li>
              <Link
                href="/produk"
                className="flex min-h-11 items-center gap-3 px-4 text-body transition-colors hover:bg-secondary"
              >
                <Store aria-hidden="true" className="size-4 text-primary" /> Belanja
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard/security"
                className="flex min-h-11 items-center gap-3 px-4 text-body transition-colors hover:bg-secondary"
              >
                <ShieldCheck aria-hidden="true" className="size-4 text-primary" /> Keamanan akun
              </Link>
            </li>
          </ul>
          <form action={logoutAction} className="border-t border-border py-1">
            <button
              type="submit"
              className="flex min-h-11 w-full cursor-pointer items-center gap-3 px-4 text-left text-body transition-colors hover:bg-secondary"
            >
              <LogOut aria-hidden="true" className="size-4 text-muted-foreground" /> Keluar
            </button>
          </form>
        </div>
      </CloseOnNavigate>
    </div>
  );
}

function AccountBarSkeleton() {
  return (
    <div className="flex items-center gap-3" aria-hidden="true">
      <div className="h-10 w-32 rounded-full bg-putih/10" />
      <div className="size-10 rounded-full bg-putih/15" />
    </div>
  );
}

/** Tab akun. Tanpa `active` (fallback prerender) tidak membaca URL, jadi tanpa penanda aktif. */
function Tabs({ nav, active }: { nav: NavItem[]; active?: boolean }) {
  return (
    <ul className="inline-flex gap-1 rounded-full bg-card p-1 shadow-kartu ring-1 ring-border">
      {nav.map((item) => {
        const content = (
          <>
            {item.icon ? <item.icon aria-hidden="true" className="size-4" /> : null}
            {item.label}
          </>
        );
        return (
          <li key={item.href} className="shrink-0">
            {active ? (
              <NavLink href={item.href} root="/dashboard" variant="tab">
                {content}
              </NavLink>
            ) : (
              <Link
                href={item.href}
                className="inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-label text-muted-foreground"
              >
                {content}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Memuat">
      <div className="h-9 w-64 animate-pulse rounded-md bg-garis" />
      <div className="h-40 animate-pulse rounded-lg bg-card shadow-kartu" />
      <div className="h-40 animate-pulse rounded-lg bg-card shadow-kartu" />
    </div>
  );
}

import type { Metadata } from "next";
import { AppShell } from "@/components/account/app-shell";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const NAV = [
  { href: "/dashboard", label: "Ringkasan" },
  { href: "/dashboard/pesanan", label: "Pesanan" },
  { href: "/dashboard/wallet", label: "Saldo" },
  { href: "/dashboard/bantuan", label: "Bantuan" },
  { href: "/dashboard/deposit", label: "Deposit" },
  { href: "/dashboard/security", label: "Keamanan" },
];

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <AppShell area="customer" nav={NAV}>
      {children}
    </AppShell>
  );
}

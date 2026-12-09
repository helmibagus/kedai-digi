import { ArrowDownToLine, LayoutDashboard, LifeBuoy, ReceiptText, ShieldCheck, Wallet } from "lucide-react";
import type { Metadata } from "next";
import { AppShell } from "@/components/account/app-shell";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const NAV = [
  { href: "/dashboard", label: "Ringkasan", icon: LayoutDashboard },
  { href: "/dashboard/pesanan", label: "Pesanan", icon: ReceiptText },
  { href: "/dashboard/deposit", label: "Isi saldo", icon: ArrowDownToLine },
  { href: "/dashboard/wallet", label: "Saldo", icon: Wallet },
  { href: "/dashboard/bantuan", label: "Bantuan", icon: LifeBuoy },
  { href: "/dashboard/security", label: "Keamanan", icon: ShieldCheck },
];

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <AppShell nav={NAV}>{children}</AppShell>;
}

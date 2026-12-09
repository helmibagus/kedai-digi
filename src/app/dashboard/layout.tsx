import type { Metadata } from "next";
import { AppShell } from "@/components/account/app-shell";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const NAV = [
  { href: "/dashboard", label: "Ringkasan" },
  { href: "/dashboard/security", label: "Keamanan" },
];

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <AppShell area="customer" nav={NAV}>
      {children}
    </AppShell>
  );
}

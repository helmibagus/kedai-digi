import type { Metadata } from "next";
import { AppShell } from "@/components/account/app-shell";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Menu admin lain (produk, pesanan, deposit, dst.) ditambahkan per phase (PRD 5).
const NAV = [
  { href: "/admin", label: "Ringkasan" },
  { href: "/admin/pesanan", label: "Pesanan" },
  { href: "/admin/produk", label: "Produk" },
  { href: "/admin/kategori", label: "Kategori & harga" },
  { href: "/admin/wallet", label: "Wallet" },
  { href: "/admin/deposits", label: "Deposit" },
  { href: "/admin/pembayaran", label: "Pembayaran" },
  { href: "/admin/security", label: "Keamanan" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AppShell area="admin" nav={NAV}>
      {children}
    </AppShell>
  );
}

import type { Metadata } from "next";
import { AppShell } from "@/components/account/app-shell";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Menu admin lain (produk, pesanan, deposit, dst.) ditambahkan per phase (PRD 5).
const NAV = [
  { href: "/admin", label: "Ringkasan" },
  { href: "/admin/hypercare", label: "Hypercare" },
  { href: "/admin/pesanan", label: "Pesanan" },
  { href: "/admin/tiket", label: "Tiket" },
  { href: "/admin/pelanggan", label: "Pelanggan" },
  { href: "/admin/produk", label: "Produk" },
  { href: "/admin/kategori", label: "Kategori & harga" },
  { href: "/admin/wallet", label: "Wallet" },
  { href: "/admin/deposits", label: "Deposit" },
  { href: "/admin/pembayaran", label: "Pembayaran" },
  { href: "/admin/konten", label: "Konten" },
  { href: "/admin/laporan", label: "Laporan" },
  { href: "/admin/log", label: "Log" },
  { href: "/admin/pengaturan", label: "Pengaturan" },
  { href: "/admin/security", label: "Keamanan" },
];

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AppShell area="admin" nav={NAV}>
      {children}
    </AppShell>
  );
}

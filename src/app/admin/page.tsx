import { Check, Minus } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { accessFor, PERMISSIONS, ROLE_LABELS, type Access, type Permission } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Admin" };

const PERMISSION_LABELS: Record<Permission, string> = {
  "orders.view": "Melihat pesanan",
  "customers.view": "Melihat pelanggan",
  "tickets.handle": "Menangani tiket support",
  "delivery.reveal": "Membuka data pengiriman pelanggan",
  "catalog.manage": "Mengelola produk, kategori, dan kurasi",
  "pricing.manage": "Mengatur harga dan margin",
  "refund.request": "Mengajukan refund manual",
  "refund.process": "Memproses refund manual",
  "wallet.adjust.request": "Mengajukan adjustment saldo",
  "wallet.adjust.approve": "Menyetujui adjustment saldo",
  "deposits.review": "Meninjau deposit bermasalah",
  "reports.finance.view": "Melihat laporan keuangan",
  "content.manage": "Mengelola konten (blog, FAQ, halaman)",
  "payments.configure": "Konfigurasi payment provider & feature flag",
  "admins.manage": "Mengelola akun admin dan role",
};

const ACCESS_LABELS: Record<Access, string> = {
  allow: "Ya",
  request: "Ajukan",
  approve: "Setujui",
  reason: "Dengan alasan",
};

export default function AdminHome() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminContent />
    </Suspense>
  );
}

async function AdminContent() {
  const user = await requireStaff();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-h1">Dashboard admin</h1>
        <Badge variant="outline">{ROLE_LABELS[user.role]}</Badge>
      </div>
      <p className="max-w-2xl text-body text-muted-foreground">
        Fondasi admin sudah siap. Modul produk, pesanan, deposit, refund, dan laporan ditambahkan bertahap
        sesuai roadmap.
      </p>
      <Card>
        <CardHeader>
          <CardTitle>Hak akses kamu</CardTitle>
          <CardDescription>
            Sesuai permission matrix. Aksi berlabel “Ajukan” membutuhkan persetujuan role lain, dan pengaju
            tidak bisa menyetujui pengajuannya sendiri.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col divide-y divide-border">
            {PERMISSIONS.map((p) => {
              const access = accessFor(user.role, p);
              return (
                <li key={p} className="flex items-center justify-between gap-4 py-2.5">
                  <span className="text-body">{PERMISSION_LABELS[p]}</span>
                  {access ? (
                    <span className="inline-flex items-center gap-1 text-label text-success">
                      <Check aria-hidden="true" className="size-4" /> {ACCESS_LABELS[access]}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-label font-normal text-muted-foreground">
                      <Minus aria-hidden="true" className="size-4" /> Tidak
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

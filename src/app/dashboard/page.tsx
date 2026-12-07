import { ShieldCheck, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  const user = await requireUser("/dashboard");
  const wallet = await db.wallet.findUnique({ where: { userId: user.id }, select: { balance: true } });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-h1">Halo, {user.name ?? "kamu"}!</h1>
        <p className="text-body text-muted-foreground">Selamat datang di Kedai Digi.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <Wallet aria-hidden="true" className="size-5 text-primary" /> Saldo
            </CardDescription>
            <CardTitle className="text-harga">{formatRupiah(wallet?.balance ?? 0n)}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-label font-normal text-muted-foreground">
              Saldo hanya bisa dipakai untuk belanja di Kedai Digi.{" "}
              <Link href="/dashboard/wallet" className="text-primary underline">
                Lihat mutasi
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription className="flex items-center gap-2">
              <ShieldCheck aria-hidden="true" className="size-5 text-primary" /> Keamanan akun
            </CardDescription>
            <CardTitle>{user.twoFactorEnabled ? "2FA aktif" : "2FA belum aktif"}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {user.twoFactorEnabled ? (
              <Alert variant="success">Login kamu dilindungi kode dari aplikasi authenticator.</Alert>
            ) : (
              <p className="text-label font-normal text-muted-foreground">
                Tambah lapisan keamanan dengan kode 2FA saat login.
              </p>
            )}
            <Button asChild variant="outline" size="sm" className="w-fit">
              <Link href="/dashboard/security">Atur keamanan</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

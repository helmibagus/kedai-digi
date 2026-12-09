import { ArrowDownToLine, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/account/page-header";
import { TopUpForm } from "@/components/wallet/top-up-form";
import { requireUser } from "@/server/auth/session";
import { formatRupiah } from "@/shared/format";
import { getMaintenance } from "@/server/ops/settings";
import { getPaymentAdapter } from "@/server/payment/registry";
import { DEPOSIT_PRESETS, getPaymentConfig } from "@/server/wallet/config";
import { getWalletBalance } from "@/server/wallet/queries";
import { createDepositAction } from "./actions";

export const metadata: Metadata = { title: "Isi saldo" };

export default function DepositPage({ searchParams }: PageProps<"/dashboard/deposit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DepositContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DepositContent({ searchParams }: Pick<PageProps<"/dashboard/deposit">, "searchParams">) {
  const user = await requireUser("/dashboard/deposit");
  const [sp, config, wallet] = await Promise.all([
    searchParams,
    getPaymentConfig(),
    getWalletBalance(user.id),
  ]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const error = one(sp.galat)?.slice(0, 120);
  const notice = one(sp.pesan);
  // Dari checkout/dashboard: nominal diisi otomatis.
  const suggested = /^\d{4,9}$/.test(one(sp.nominal) ?? "") ? one(sp.nominal) : undefined;
  const maintenance = await getMaintenance();
  const available = config.qrisEnabled && getPaymentAdapter() !== null && !maintenance.enabled;
  const presets = DEPOSIT_PRESETS.filter((p) => p >= config.minDeposit && p <= config.maxDeposit);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ArrowDownToLine}
        title="Isi saldo"
        description="Bayar pakai QRIS dari aplikasi bank atau e-wallet apa pun. Saldo masuk otomatis."
        actions={
          <Button asChild variant="outline">
            <Link href="/dashboard/deposit/history">
              <History aria-hidden="true" /> Riwayat isi saldo
            </Link>
          </Button>
        }
      />

      {maintenance.enabled ? (
        <Alert variant="warning" role="status">
          {maintenance.message}
        </Alert>
      ) : !available || notice === "belum-tersedia" ? (
        <Alert variant="warning" role="status">
          Isi saldo lewat QRIS segera hadir. Kami sedang menyiapkan payment gateway; halaman ini aktif begitu
          siap.
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="warning" role="alert">
          {error}
        </Alert>
      ) : null}

      <TopUpForm
        action={createDepositAction}
        presets={presets.map((p) => p.toString())}
        balance={(wallet?.balance ?? 0n).toString()}
        min={config.minDeposit.toString()}
        max={config.maxDeposit.toString()}
        suggested={suggested}
        disabled={!available}
        limitNote={
          <>
            Minimal {formatRupiah(config.minDeposit)}, maksimal {formatRupiah(config.maxDeposit)} per
            transaksi dan {formatRupiah(config.dailyMaxPerUser)} per hari. Kode unik beberapa rupiah ikut
            masuk ke saldo. Saldo tidak dapat dicairkan ke rekening.
          </>
        }
      />
    </div>
  );
}

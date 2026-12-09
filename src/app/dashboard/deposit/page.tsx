import { QrCode } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/server/auth/session";
import { formatRupiah } from "@/shared/format";
import { getMaintenance } from "@/server/ops/settings";
import { getPaymentAdapter } from "@/server/payment/registry";
import { DEPOSIT_PRESETS, getPaymentConfig } from "@/server/wallet/config";
import { createDepositAction } from "./actions";

export const metadata: Metadata = { title: "Deposit saldo" };

export default function DepositPage({ searchParams }: PageProps<"/dashboard/deposit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DepositContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DepositContent({ searchParams }: Pick<PageProps<"/dashboard/deposit">, "searchParams">) {
  await requireUser("/dashboard/deposit");
  const [sp, config] = await Promise.all([searchParams, getPaymentConfig()]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const error = one(sp.galat)?.slice(0, 120);
  const notice = one(sp.pesan);
  // Dari checkout: nominal kekurangan saldo diisi otomatis.
  const suggested = /^\d{4,9}$/.test(one(sp.nominal) ?? "") ? one(sp.nominal) : undefined;
  const maintenance = await getMaintenance();
  const available = config.qrisEnabled && getPaymentAdapter() !== null && !maintenance.enabled;
  const presets = DEPOSIT_PRESETS.filter((p) => p >= config.minDeposit && p <= config.maxDeposit);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Deposit saldo</h1>
        <p className="text-body text-muted-foreground">
          Bayar pakai QRIS dari aplikasi bank atau e-wallet apa pun. Saldo masuk otomatis setelah pembayaran
          terverifikasi.
        </p>
      </div>

      {maintenance.enabled ? (
        <Alert variant="warning" role="status">
          {maintenance.message}
        </Alert>
      ) : !available || notice === "belum-tersedia" ? (
        <Alert variant="warning" role="status">
          Deposit QRIS segera hadir. Kami sedang menyiapkan payment gateway; halaman ini akan aktif begitu
          siap.
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="warning" role="alert">
          {error}
        </Alert>
      ) : null}

      <form
        action={createDepositAction}
        className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5"
      >
        <fieldset className="flex flex-col gap-3">
          <legend className="text-label">Pilih nominal</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {presets.map((p, i) => (
              <label
                key={p.toString()}
                className="flex cursor-pointer items-center justify-center rounded-md border border-border px-3 py-3 text-label has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
              >
                <input
                  type="radio"
                  name="preset"
                  value={p.toString()}
                  defaultChecked={i === 2}
                  className="sr-only"
                />
                {formatRupiah(p)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1">
          <label htmlFor="custom" className="text-label">
            Atau nominal lain
          </label>
          <Input
            id="custom"
            name="custom"
            inputMode="numeric"
            placeholder="mis. 75000"
            maxLength={12}
            defaultValue={suggested}
          />
          <span className="text-caption text-muted-foreground">
            Minimal {formatRupiah(config.minDeposit)}, maksimal {formatRupiah(config.maxDeposit)} per
            transaksi dan {formatRupiah(config.dailyMaxPerUser)} per hari. Ada kode unik beberapa rupiah yang
            ikut masuk ke saldo.
          </span>
        </div>
        <Button type="submit" size="lg" disabled={!available}>
          <QrCode aria-hidden="true" /> Bayar dengan QRIS
        </Button>
      </form>

      <p className="text-caption text-muted-foreground">
        Saldo tidak dapat dicairkan ke rekening dan hanya bisa dipakai di Kedai Digi.{" "}
        <Link href="/dashboard/deposit/history" className="underline">
          Lihat riwayat deposit
        </Link>
      </p>
    </div>
  );
}

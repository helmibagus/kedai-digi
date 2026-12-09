import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth/session";
import { env } from "@/server/env";
import { countCustomers, getLaunchSettings } from "@/server/ops/launch";
import { hypercareDay, HYPERCARE_DAYS } from "@/server/ops/launch-rules";
import { DEFAULT_MAINTENANCE_MESSAGE, getAlertSettings, getMaintenance } from "@/server/ops/settings";
import { saveLaunchSettingsAction, saveOpsSettingsAction, testAlertAction } from "./actions";

export const metadata: Metadata = { title: "Pengaturan" };

const MESSAGES: Record<string, { tone: "success" | "warning"; text: string }> = {
  disimpan: { tone: "success", text: "Pengaturan disimpan." },
  "tidak-valid": { tone: "warning", text: "Isian tidak valid." },
  "reauth-gagal": { tone: "warning", text: "Password atau kode 2FA salah. Tidak ada yang diubah." },
  "reauth-limit": { tone: "warning", text: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
  "uji-terkirim": { tone: "success", text: "Alert uji dikirim. Cek email (dan Telegram bila terpasang)." },
  "uji-tunggu": {
    tone: "warning",
    text: "Alert uji baru saja dikirim. Tunggu sebentar sebelum mencoba lagi.",
  },
  "uji-gagal": { tone: "warning", text: "Alert uji gagal dikirim. Cek log aplikasi." },
  "launch-disimpan": { tone: "success", text: "Pengaturan soft launch disimpan." },
  "launch-tidak-valid": {
    tone: "warning",
    text: "Isian soft launch tidak valid. Kode 6–40 karakter (huruf, angka, tanda hubung), kuota 1–100.000.",
  },
  "launch-perlu-kode": { tone: "warning", text: "Mode undangan butuh kode undangan. Isi kode baru." },
};

export default function SettingsPage({ searchParams }: PageProps<"/admin/pengaturan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings searchParams={searchParams} />
    </Suspense>
  );
}

async function Settings({ searchParams }: Pick<PageProps<"/admin/pengaturan">, "searchParams">) {
  await requirePermission("payments.configure");
  const sp = await searchParams;
  const pesan = Array.isArray(sp.pesan) ? sp.pesan[0] : sp.pesan;
  const [maintenance, alerts, launch, customers] = await Promise.all([
    getMaintenance(),
    getAlertSettings(),
    getLaunchSettings(),
    countCustomers(),
  ]);
  const day = hypercareDay(launch.startedAt, new Date());
  const e = env();
  const telegram = Boolean(e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_ALERT_CHAT_ID);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Pengaturan operasional</h1>
        <p className="text-body text-muted-foreground">Maintenance mode dan alert untuk admin.</p>
      </div>
      {pesan && MESSAGES[pesan] ? <Alert variant={MESSAGES[pesan].tone}>{MESSAGES[pesan].text}</Alert> : null}
      {maintenance.enabled ? (
        <Alert variant="warning">Maintenance mode AKTIF: deposit dan pembelian sedang ditutup.</Alert>
      ) : null}

      <form
        action={saveOpsSettingsAction}
        className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5"
      >
        <section className="flex flex-col gap-3">
          <h2 className="text-h3">Maintenance mode</h2>
          <label className="flex items-center gap-2 text-label">
            <input
              type="checkbox"
              name="maintenance"
              defaultChecked={maintenance.enabled}
              className="size-4"
            />
            Tutup deposit dan pembelian sementara (katalog tetap bisa dilihat)
          </label>
          <div className="flex flex-col gap-1">
            <label htmlFor="message" className="text-caption text-muted-foreground">
              Pesan untuk pelanggan (kosongkan untuk pesan bawaan)
            </label>
            <Input
              id="message"
              name="message"
              maxLength={300}
              defaultValue={maintenance.enabled ? (maintenance.message ?? "") : ""}
              placeholder={DEFAULT_MAINTENANCE_MESSAGE}
            />
          </div>
        </section>
        <section className="flex flex-col gap-3 border-t border-border pt-5">
          <h2 className="text-h3">Alert</h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="supplierBalanceMin" className="text-caption text-muted-foreground">
              Kirim alert bila saldo HStockPlus di bawah (USD)
            </label>
            <Input
              id="supplierBalanceMin"
              name="supplierBalanceMin"
              inputMode="decimal"
              defaultValue={String(alerts.supplierBalanceMin)}
              className="w-40"
              required
            />
          </div>
          <p className="text-caption text-muted-foreground">
            Alert lain otomatis: pesanan tidak pasti, supplier menolak karena saldo, job gagal 2×
            berturut-turut, selisih rekonsiliasi wallet, dan webhook gagal verifikasi berulang. Dikirim ke
            email SUPER_ADMIN (dan FINANCE untuk urusan uang){telegram ? " serta Telegram." : "."}
          </p>
        </section>
        <ReauthFields id="ops" />
        <Button type="submit" className="w-fit">
          Simpan
        </Button>
      </form>

      <form
        action={saveLaunchSettingsAction}
        className="flex flex-col gap-5 rounded-lg border border-border bg-card p-5"
      >
        <section className="flex flex-col gap-3">
          <h2 className="text-h3">Soft launch</h2>
          <p className="text-body text-muted-foreground">
            Pelanggan saat ini: <span className="font-semibold text-foreground">{customers}</span>
            {launch.mode === "invite" ? ` dari kuota ${launch.maxCustomers}` : ""}.{" "}
            {day
              ? `Hypercare hari ke-${Math.min(day, HYPERCARE_DAYS)} dari ${HYPERCARE_DAYS}.`
              : "Hypercare belum dimulai."}
          </p>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-label">Pendaftaran</legend>
            <label className="flex items-center gap-2 text-body">
              <input type="radio" name="mode" value="invite" defaultChecked={launch.mode === "invite"} />
              Hanya dengan kode undangan (soft launch)
            </label>
            <label className="flex items-center gap-2 text-body">
              <input type="radio" name="mode" value="public" defaultChecked={launch.mode === "public"} />
              Terbuka untuk umum
            </label>
          </fieldset>
          <div className="flex flex-col gap-1">
            <label htmlFor="inviteCode" className="text-caption text-muted-foreground">
              Kode undangan baru{" "}
              {launch.inviteCodeHash ? "(kosongkan untuk tetap memakai kode lama)" : "(belum ada kode)"}
            </label>
            <Input
              id="inviteCode"
              name="inviteCode"
              autoComplete="off"
              className="w-64"
              placeholder="mis. KEDAI-BETA"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="maxCustomers" className="text-caption text-muted-foreground">
              Kuota pelanggan selama mode undangan
            </label>
            <Input
              id="maxCustomers"
              name="maxCustomers"
              inputMode="numeric"
              defaultValue={String(launch.maxCustomers)}
              className="w-40"
              required
            />
          </div>
          <label className="flex items-center gap-2 text-label">
            <input type="checkbox" name="startHypercare" className="size-4" />
            {launch.startedAt
              ? "Mulai ulang hitungan hypercare dari hari ini"
              : "Mulai hypercare 14 hari dari hari ini"}
          </label>
          <p className="text-caption text-muted-foreground">
            Batas deposit soft launch diatur di Admin → Pembayaran. Rutinitas harian ada di Admin → Hypercare.
          </p>
        </section>
        <ReauthFields id="launch" />
        <Button type="submit" className="w-fit">
          Simpan soft launch
        </Button>
      </form>

      <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
        <h2 className="text-h3">Saluran alert</h2>
        <p className="text-body">
          Email: aktif · Telegram:{" "}
          {telegram ? "aktif" : "belum (isi TELEGRAM_BOT_TOKEN dan TELEGRAM_ALERT_CHAT_ID di Vercel)"}
        </p>
        <form action={testAlertAction}>
          <Button type="submit" variant="outline">
            Kirim alert uji
          </Button>
        </form>
      </section>
    </div>
  );
}

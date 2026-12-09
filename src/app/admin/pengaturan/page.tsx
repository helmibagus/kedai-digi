import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { ReauthFields } from "@/components/admin/reauth-fields";
import { Pill } from "@/components/admin/pill";
import { AdminHeader } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getLoyaltyConfig } from "@/server/account/loyalty";
import { requirePermission } from "@/server/auth/session";
import { env } from "@/server/env";
import { getBusinessUncached } from "@/server/legal/business";
import { getBlocklistUncached } from "@/server/security/blocklist";
import { BUSINESS_FIELD_LABELS, missingBusinessFields } from "@/server/legal/business-rules";
import { countCustomers, getLaunchSettings } from "@/server/ops/launch";
import { hypercareDay, HYPERCARE_DAYS } from "@/server/ops/launch-rules";
import { DEFAULT_MAINTENANCE_MESSAGE, getAlertSettings, getMaintenance } from "@/server/ops/settings";
import {
  saveBlocklistAction,
  saveBusinessAction,
  saveLaunchSettingsAction,
  saveLoyaltyAction,
  saveOpsSettingsAction,
  testAlertAction,
} from "./actions";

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
  "usaha-disimpan": {
    tone: "success",
    text: "Identitas usaha disimpan. Halaman legal dan footer ikut diperbarui.",
  },
  "usaha-tidak-valid": { tone: "warning", text: "Identitas usaha tidak valid." },
  "blokir-disimpan": {
    tone: "success",
    text: "Daftar blokir disimpan. Berlaku paling lambat beberapa menit.",
  },
  "blokir-tidak-valid": { tone: "warning", text: "Ada entri yang tidak valid:" },
  "level-disimpan": { tone: "success", text: "Level pembeli disimpan. Berlaku untuk checkout berikutnya." },
  "level-tidak-valid": { tone: "warning", text: "Level pembeli tidak disimpan." },
};

const CARD = "flex scroll-mt-8 flex-col gap-5 rounded-xl border border-garis bg-card p-5 sm:p-6";

const SECTIONS = [
  ["operasional", "Maintenance & alert"],
  ["usaha", "Identitas usaha"],
  ["peluncuran", "Soft launch"],
  ["blokir", "Daftar blokir"],
  ["level", "Level pembeli"],
  ["alert", "Saluran alert"],
] as const;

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
  const [maintenance, alerts, launch, customers, business] = await Promise.all([
    getMaintenance(),
    getAlertSettings(),
    getLaunchSettings(),
    countCustomers(),
    getBusinessUncached(),
  ]);
  const [blocklist, loyalty] = await Promise.all([getBlocklistUncached(), getLoyaltyConfig()]);
  const missingBusiness = missingBusinessFields(business);
  const detail = Array.isArray(sp.detail) ? sp.detail[0] : sp.detail;
  const day = hypercareDay(launch.startedAt, new Date());
  const e = env();
  const telegram = Boolean(e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_ALERT_CHAT_ID);

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Pengaturan operasional"
        description="Maintenance, identitas usaha, peluncuran, daftar blokir, level pembeli, dan alert."
        meta={
          <>
            <Pill tone={maintenance.enabled ? "wait" : "ok"}>
              {maintenance.enabled ? "Maintenance aktif" : "Toko buka"}
            </Pill>
            <Pill tone={missingBusiness.length ? "wait" : "ok"}>
              {missingBusiness.length
                ? `Identitas usaha kurang ${missingBusiness.length}`
                : "Identitas usaha lengkap"}
            </Pill>
            <Pill tone={launch.mode === "invite" ? "wait" : "ok"}>
              {launch.mode === "invite" ? "Pendaftaran dengan undangan" : "Pendaftaran terbuka"}
            </Pill>
          </>
        }
      />
      {pesan && MESSAGES[pesan] ? (
        <Alert variant={MESSAGES[pesan].tone}>
          {MESSAGES[pesan].text}
          {detail ? ` ${detail.slice(0, 160)}` : ""}
        </Alert>
      ) : null}
      {maintenance.enabled ? (
        <Alert variant="warning">Maintenance mode AKTIF: deposit dan pembelian sedang ditutup.</Alert>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label="Bagian pengaturan" className="hidden xl:sticky xl:top-8 xl:block">
          <ul className="flex flex-col gap-0.5 border-l-2 border-garis text-caption">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="-ml-0.5 block border-l-2 border-transparent py-1.5 pl-3 text-muted-foreground hover:border-hijau-kedai hover:text-foreground"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex max-w-3xl min-w-0 flex-col gap-5">
          <form id="operasional" action={saveOpsSettingsAction} className={CARD}>
            <section className="flex flex-col gap-3">
              <h2 className="text-h3">Maintenance mode</h2>
              <label className="flex items-center gap-3 rounded-lg bg-krem px-3 py-2.5 text-label font-medium">
                <input
                  type="checkbox"
                  name="maintenance"
                  defaultChecked={maintenance.enabled}
                  className="size-5 accent-primary"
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
            <section className="flex flex-col gap-3 border-t border-dashed border-garis pt-5">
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

          <form id="usaha" action={saveBusinessAction} className={CARD}>
            <div className="flex flex-col gap-1">
              <h2 className="text-h3">Identitas usaha</h2>
              <p className="text-caption text-muted-foreground">
                Dipakai di Syarat &amp; Ketentuan, Kebijakan Privasi, Kebijakan Refund, Kontak, Tentang Kami,
                dan footer. Selama ada yang kosong, halaman legal tampil sebagai draf dan tidak diindeks mesin
                pencari.
              </p>
              {missingBusiness.length ? (
                <p className="rounded-lg bg-kunyit-muda px-3 py-2 text-caption text-warning">
                  Belum diisi: {missingBusiness.map((k) => BUSINESS_FIELD_LABELS[k]).join(", ")}.
                </p>
              ) : (
                <p className="text-caption text-success">Lengkap. Halaman legal sudah final.</p>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["legalName", "Nama badan usaha (sesuai NIB)", "mis. CV Kedai Digital Nusantara", "text"],
                  ["nib", "NIB (13 angka)", "", "text"],
                  ["email", "Email layanan & pengaduan", "halo@kedaidigi.com", "email"],
                  ["whatsapp", "WhatsApp Business", "08… atau 628…", "tel"],
                  ["hours", "Jam layanan", "mis. Setiap hari, 09.00–21.00 WIB", "text"],
                  ["deliveryRetentionDays", "Masa simpan data pesanan (hari)", "mis. 30", "number"],
                  ["effectiveDate", "Tanggal berlaku dokumen legal", "", "date"],
                ] as const
              ).map(([name, label, placeholder, type]) => (
                <div key={name} className="flex flex-col gap-1">
                  <label htmlFor={`biz-${name}`} className="text-caption text-muted-foreground">
                    {label}
                  </label>
                  <Input
                    id={`biz-${name}`}
                    name={name}
                    type={type}
                    placeholder={placeholder}
                    defaultValue={business[name] === null ? "" : String(business[name])}
                  />
                </div>
              ))}
              <div className="flex flex-col gap-1 sm:col-span-2">
                <label htmlFor="biz-address" className="text-caption text-muted-foreground">
                  Alamat usaha
                </label>
                <Input id="biz-address" name="address" defaultValue={business.address} />
              </div>
            </div>
            <p className="text-caption text-muted-foreground">
              Mengubah tanggal berlaku membuat pendaftar berikutnya menyetujui versi dokumen yang baru. Data
              pesanan yang lebih tua dari masa simpan dihapus otomatis oleh job harian. Tinjau isi dokumen
              bersama konsultan hukum sebelum peluncuran publik.
            </p>
            <Button type="submit" className="w-fit">
              Simpan identitas usaha
            </Button>
          </form>

          <form id="peluncuran" action={saveLaunchSettingsAction} className={CARD}>
            <section className="flex flex-col gap-3">
              <h2 className="text-h3">Soft launch</h2>
              <p className="text-caption text-muted-foreground">
                Pelanggan saat ini: <span className="font-semibold text-foreground">{customers}</span>
                {launch.mode === "invite" ? ` dari kuota ${launch.maxCustomers}` : ""}.{" "}
                {day
                  ? `Hypercare hari ke-${Math.min(day, HYPERCARE_DAYS)} dari ${HYPERCARE_DAYS}.`
                  : "Hypercare belum dimulai."}
              </p>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-label font-semibold">Pendaftaran</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-garis px-3 py-2.5 text-body has-checked:border-hijau-kedai has-checked:bg-hijau-muda/50">
                    <input
                      type="radio"
                      name="mode"
                      value="invite"
                      defaultChecked={launch.mode === "invite"}
                      className="size-4 accent-primary"
                    />
                    Hanya dengan kode undangan
                  </label>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-garis px-3 py-2.5 text-body has-checked:border-hijau-kedai has-checked:bg-hijau-muda/50">
                    <input
                      type="radio"
                      name="mode"
                      value="public"
                      defaultChecked={launch.mode === "public"}
                      className="size-4 accent-primary"
                    />
                    Terbuka untuk umum
                  </label>
                </div>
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
              <label className="flex items-center gap-3 text-label">
                <input type="checkbox" name="startHypercare" className="size-5 accent-primary" />
                {launch.startedAt
                  ? "Mulai ulang hitungan hypercare dari hari ini"
                  : "Mulai hypercare 14 hari dari hari ini"}
              </label>
              <p className="text-caption text-muted-foreground">
                Batas deposit soft launch diatur di Admin → Pembayaran. Rutinitas harian ada di Admin →
                Hypercare.
              </p>
            </section>
            <ReauthFields id="launch" />
            <Button type="submit" className="w-fit">
              Simpan soft launch
            </Button>
          </form>

          <form id="blokir" action={saveBlocklistAction} className={CARD}>
            <div className="flex flex-col gap-1">
              <h2 className="text-h3">Daftar blokir</h2>
              <p className="text-caption text-muted-foreground">
                Menolak registrasi dan login pelanggan dari email, domain email, atau IP berikut. Satu entri
                per baris. IP boleh berupa awalan, mis. <span className="font-mono">203.0.113.*</span>. Akun
                staf tidak terkena. Untuk akun yang sudah ada, pakai juga &quot;Tangguhkan akun&quot; di
                halaman pelanggan.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["emails", "Email", blocklist.emails],
                  ["domains", "Domain email", blocklist.domains],
                  ["ips", "IP", blocklist.ips],
                ] as const
              ).map(([name, label, values]) => (
                <div key={name} className="flex flex-col gap-1">
                  <label htmlFor={`blk-${name}`} className="text-caption text-muted-foreground">
                    {label} ({values.length})
                  </label>
                  <textarea
                    id={`blk-${name}`}
                    name={name}
                    rows={5}
                    defaultValue={values.join("\n")}
                    className="w-full rounded-lg border border-input bg-krem/50 px-3 py-2 font-mono text-caption"
                  />
                </div>
              ))}
            </div>
            <Button type="submit" className="w-fit">
              Simpan daftar blokir
            </Button>
          </form>

          <form id="level" action={saveLoyaltyAction} className={CARD}>
            <div className="flex flex-col gap-1">
              <h2 className="text-h3">Level pembeli</h2>
              <p className="text-caption text-muted-foreground">
                Diskon untuk semua produk berdasarkan total belanja bersih pelanggan (pesanan selesai
                dikurangi refund). Harga setelah diskon tidak pernah di bawah modal + margin minimum, jadi
                produk bermargin tipis bisa mendapat potongan lebih kecil.
              </p>
            </div>
            <label className="flex items-center gap-3 rounded-lg bg-krem px-3 py-2.5 text-label font-medium">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={loyalty.enabled}
                className="size-5 accent-primary"
              />
              Diskon level aktif
            </label>
            <div className="overflow-x-auto rounded-lg border border-garis">
              <table className="kd-tabel min-w-[30rem]">
                <thead>
                  <tr>
                    <th className="py-1 pr-2 font-medium">Level</th>
                    <th className="py-1 pr-2 font-medium">Nama</th>
                    <th className="py-1 pr-2 font-medium">Total belanja minimal (Rp)</th>
                    <th className="py-1 font-medium">Diskon (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {loyalty.levels.map((l) => (
                    <tr key={l.level}>
                      <td className="py-1 pr-2">
                        <span className="grid size-7 place-items-center rounded-full bg-hijau-kedai text-caption font-bold text-kunyit tabular-nums">
                          {l.level}
                        </span>
                      </td>
                      <td className="py-1 pr-2">
                        <Input
                          name={`name-${l.level}`}
                          defaultValue={l.name}
                          maxLength={30}
                          aria-label={`Nama level ${l.level}`}
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <Input
                          name={`min-${l.level}`}
                          inputMode="numeric"
                          defaultValue={l.minSpent.toString()}
                          aria-label={`Total belanja minimal level ${l.level}`}
                        />
                      </td>
                      <td className="py-1">
                        <Input
                          name={`pct-${l.level}`}
                          type="number"
                          min={0}
                          max={20}
                          step={0.5}
                          defaultValue={l.discountBps / 100}
                          className="w-24"
                          aria-label={`Diskon level ${l.level} dalam persen`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ReauthFields id="level" />
            <Button type="submit" className="w-fit">
              Simpan level pembeli
            </Button>
          </form>

          <section id="alert" className={CARD}>
            <h2 className="text-h3">Saluran alert</h2>
            <ul className="flex flex-col gap-2 text-body">
              <li className="flex items-center gap-2">
                <Pill tone="ok">Aktif</Pill> Email
              </li>
              <li className="flex flex-wrap items-center gap-2">
                <Pill tone={telegram ? "ok" : "muted"}>{telegram ? "Aktif" : "Belum"}</Pill> Telegram
                {telegram ? null : (
                  <span className="text-caption text-muted-foreground">
                    (isi TELEGRAM_BOT_TOKEN dan TELEGRAM_ALERT_CHAT_ID di Vercel)
                  </span>
                )}
              </li>
            </ul>
            <form action={testAlertAction}>
              <Button type="submit" variant="outline">
                Kirim alert uji
              </Button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

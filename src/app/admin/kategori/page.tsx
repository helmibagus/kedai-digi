import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { cn } from "@/shared/utils";
import { AdminEmpty, AdminHeader } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/server/auth/session";
import { listAdminCategories } from "@/server/catalog/admin-queries";
import { getFxStatus, isFxAuto } from "@/server/catalog/fx";
import { getPricingConfig, latestFxRate } from "@/server/catalog/settings";
import { formatDateTimeWib } from "@/shared/format";
import { formatRupiah } from "@/shared/format";
import {
  refreshFxAction,
  setUsdRateAction,
  updateCategoryAction,
  updateTiersAction,
} from "../produk/actions";

export const metadata: Metadata = { title: "Kategori & aturan harga" };

export default function AdminCategoriesPage({ searchParams }: PageProps<"/admin/kategori">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminCategories searchParams={searchParams} />
    </Suspense>
  );
}

function bpsToPercent(bps: bigint): string {
  const whole = bps / 100n;
  const frac = bps % 100n;
  return frac ? `${whole}.${frac.toString().padStart(2, "0").replace(/0$/, "")}` : whole.toString();
}

async function AdminCategories({ searchParams }: Pick<PageProps<"/admin/kategori">, "searchParams">) {
  await requirePermission("pricing.manage");
  const sp = await searchParams;
  const pesan = Array.isArray(sp.pesan) ? sp.pesan[0] : sp.pesan;
  const [categories, config, usdRate, fxAuto, fxStatus] = await Promise.all([
    listAdminCategories(),
    getPricingConfig(),
    latestFxRate("USD"),
    isFxAuto(),
    getFxStatus(),
  ]);
  const tiers = config.tiers;
  const tierText = tiers
    .map((t, i) => {
      const next = tiers[i + 1];
      const range =
        i === 0 && next
          ? `modal < ${formatRupiah(next.minCost)}`
          : next
            ? `${formatRupiah(t.minCost)}–${formatRupiah(next.minCost - 1n)}`
            : i === 0
              ? "semua modal"
              : `> ${formatRupiah(t.minCost - 1n)}`;
      return `${range}: ${bpsToPercent(t.bps)}%`;
    })
    .join(" · ");
  const threeTiers = tiers.length === 3;

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Kategori & aturan harga"
        description={
          <>
            Markup global berjenjang menurut modal ({tierText}), dibulatkan ke atas{" "}
            {formatRupiah(config.roundingStep)}, margin minimum {formatRupiah(config.minMargin)} di atas modal
            + biaya QRIS. Aturan kategori menggantikan aturan global. Perubahan berlaku pada sinkronisasi
            berikutnya.
          </>
        }
      />

      {pesan === "jenjang-disimpan" ? (
        <Alert variant="success" role="status">
          Markup berjenjang disimpan. Harga baru berlaku pada sinkronisasi berikutnya; perubahan &gt; 10% pada
          produk aktif masuk Review harga.
        </Alert>
      ) : pesan === "jenjang-tidak-valid" ? (
        <Alert variant="warning" role="status">
          Jenjang tidak valid. Persen 0–500, dan batas kedua harus lebih besar dari batas pertama.
        </Alert>
      ) : pesan === "kurs-disimpan" ? (
        <Alert variant="success" role="status">
          Kurs manual disimpan dan mode otomatis dimatikan. Harga baru berlaku pada sinkronisasi berikutnya.
        </Alert>
      ) : pesan === "kurs-otomatis" ? (
        <Alert variant="success" role="status">
          Kurs otomatis aktif dan sudah diperbarui. Harga baru berlaku pada sinkronisasi berikutnya.
        </Alert>
      ) : pesan === "kurs-otomatis-gagal" ? (
        <Alert variant="warning" role="status">
          Mode otomatis aktif, tetapi kurs belum bisa diambil sekarang ({fxStatus?.message}). Kurs lama tetap
          dipakai.
        </Alert>
      ) : pesan === "kurs-tidak-valid" ? (
        <Alert variant="warning" role="status">
          Kurs tidak valid. Isi angka antara 5.000 dan 50.000, mis. 16250.
        </Alert>
      ) : pesan === "kategori-disimpan" ? (
        <Alert variant="success" role="status">
          Kategori disimpan.
        </Alert>
      ) : pesan === "nilai-harga" ? (
        <Alert variant="warning" role="status">
          Nilai markup tidak valid. Isi angka rupiah untuk markup tetap, atau persen (maks. 500) untuk markup
          persen.
        </Alert>
      ) : pesan ? (
        <Alert variant="warning" role="status">
          Perubahan tidak bisa disimpan. Muat ulang halaman dan coba lagi.
        </Alert>
      ) : null}

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="jenjang"
          className="flex flex-col gap-3 rounded-xl border border-garis bg-card p-5"
        >
          <h2 id="jenjang" className="text-h3">
            Markup global berjenjang
          </h2>
          <p className="max-w-2xl text-caption text-muted-foreground">
            Produk murah mendapat persen lebih besar, produk mahal lebih kecil agar tetap bersaing. Di awal
            setiap jenjang harga tidak pernah lebih murah dari harga tertinggi jenjang sebelumnya.
          </p>
          <form action={updateTiersAction} className="flex flex-col gap-4 text-body">
            <div className="flex flex-wrap items-end gap-2 rounded-lg bg-krem p-3">
              <TierField
                id="persen1"
                label="Modal di bawah batas 1"
                suffix="%"
                value={threeTiers ? bpsToPercent(tiers[0]!.bps) : "30"}
              />
              <TierField
                id="batas1"
                label="Batas 1"
                prefix="Rp"
                value={threeTiers ? tiers[1]!.minCost.toString() : "50000"}
              />
              <TierField
                id="persen2"
                label="Batas 1 s/d batas 2"
                suffix="%"
                value={threeTiers ? bpsToPercent(tiers[1]!.bps) : "25"}
              />
              <TierField
                id="batas2"
                label="Batas 2"
                prefix="Rp"
                value={threeTiers ? (tiers[2]!.minCost - 1n).toString() : "200000"}
              />
              <TierField
                id="persen3"
                label="Di atas batas 2"
                suffix="%"
                value={threeTiers ? bpsToPercent(tiers[2]!.bps) : "20"}
              />
            </div>
            <Button type="submit" className="w-fit">
              Simpan jenjang
            </Button>
          </form>
        </section>

        <section
          aria-labelledby="kurs"
          className="flex flex-col gap-4 rounded-xl border border-garis bg-card p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="kurs" className="text-h3">
                Kurs USD → IDR{" "}
                <Badge variant={fxAuto ? "success" : "outline"}>{fxAuto ? "Otomatis" : "Manual"}</Badge>
              </h2>
              <p className="text-h2 leading-tight font-bold tabular-nums">
                {usdRate ? `Rp${Number(usdRate).toLocaleString("id-ID")}` : "Belum ada kurs"}
                <span className="ml-1.5 text-caption font-normal text-muted-foreground">per 1 USD</span>
              </p>
              <p className="max-w-2xl text-caption text-muted-foreground">
                Harga HStockPlus dalam USD. Modal dihitung dengan kurs ini ditambah buffer{" "}
                {bpsToPercent(config.fxBufferBps)}%.{" "}
                {usdRate
                  ? `Kurs aktif: Rp${Number(usdRate).toLocaleString("id-ID")}.`
                  : "Belum ada kurs — sinkronisasi tidak bisa jalan."}{" "}
                {fxAuto
                  ? "Diperbarui otomatis setiap hari sebelum sinkronisasi, dari data Bank Indonesia via Frankfurter. Perubahan lebih dari 5% ditahan untuk dicek manual."
                  : "Mode manual: kurs tidak berubah sampai kamu mengubahnya."}
              </p>
              {fxStatus ? (
                <p
                  className={
                    fxStatus.ok ? "text-caption text-muted-foreground" : "text-caption text-destructive"
                  }
                >
                  Pengecekan terakhir {formatDateTimeWib(new Date(fxStatus.checkedAt))}: {fxStatus.message}
                  {fxStatus.date ? ` (data ${fxStatus.date}, ${fxStatus.source})` : ""}.
                </p>
              ) : null}
            </div>
            <form action={refreshFxAction}>
              <Button type="submit" variant={fxAuto ? "outline" : "secondary"}>
                {fxAuto ? "Perbarui sekarang" : "Aktifkan kurs otomatis"}
              </Button>
            </form>
          </div>
          <form
            action={setUsdRateAction}
            className="flex flex-wrap items-end gap-3 border-t border-dashed border-garis pt-4"
          >
            <div className="flex w-40 flex-col gap-1">
              <label htmlFor="kurs-usd" className="text-caption text-muted-foreground">
                Kurs manual: 1 USD = Rp
              </label>
              <Input
                id="kurs-usd"
                name="rate"
                inputMode="decimal"
                required
                maxLength={12}
                defaultValue={usdRate ? String(Math.round(Number(usdRate))) : ""}
              />
            </div>
            <Button type="submit" variant="ghost">
              Simpan kurs manual
            </Button>
            <span className="text-caption text-muted-foreground">
              Menyimpan kurs manual mematikan mode otomatis.
            </span>
          </form>
        </section>
      </div>

      <div className="-mb-2 flex flex-col gap-1">
        <h2 className="text-h3">Kategori ({categories.length})</h2>
        <p id="catatan-blokir" className="text-caption text-muted-foreground">
          Memblokir menolak semua produk di kategori itu, termasuk yang masuk dari sinkronisasi berikutnya.
        </p>
      </div>
      {categories.length === 0 ? (
        <AdminEmpty
          title="Belum ada kategori."
          body="Kategori dibuat otomatis saat sinkronisasi supplier pertama."
        />
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {categories.map((c) => (
            <li
              key={c.id}
              className={cn(
                "rounded-xl border bg-card p-5",
                c.isBlocked ? "border-kunyit/70" : "border-garis",
                !c.isActive && "bg-card/60",
              )}
            >
              <form action={updateCategoryAction} className="flex flex-col gap-4">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="back" value="/admin/kategori" />
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-h3">{c.name}</h3>
                  <span className="rounded-full bg-krem px-2 py-0.5 text-caption tabular-nums text-muted-foreground">
                    {c.productCount} produk
                  </span>
                  {c.isBlocked ? <Badge variant="warning">Diblokir</Badge> : null}
                  {c.isFeatured ? <Badge variant="accent">Unggulan</Badge> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-garis bg-card px-3 text-caption font-medium text-muted-foreground transition-colors has-checked:border-hijau-kedai has-checked:bg-hijau-muda has-checked:text-hijau-kedai">
                    <input
                      type="checkbox"
                      name="isActive"
                      defaultChecked={c.isActive}
                      className="size-4 accent-primary"
                    />
                    Tampil di katalog
                  </label>
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-garis bg-card px-3 text-caption font-medium text-muted-foreground transition-colors has-checked:border-kunyit has-checked:bg-kunyit-muda has-checked:text-tinta">
                    <input
                      type="checkbox"
                      name="isFeatured"
                      defaultChecked={c.isFeatured}
                      className="size-4 accent-primary"
                    />
                    Unggulan di beranda
                  </label>
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-garis bg-card px-3 text-caption font-medium text-muted-foreground transition-colors has-checked:border-destructive/50 has-checked:bg-destructive/10 has-checked:text-destructive">
                    <input
                      type="checkbox"
                      name="isBlocked"
                      defaultChecked={c.isBlocked}
                      className="size-4 accent-primary"
                      aria-describedby="catatan-blokir"
                    />
                    Blokir kategori
                  </label>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`mode-${c.id}`} className="text-caption text-muted-foreground">
                      Aturan harga
                    </label>
                    <select
                      id={`mode-${c.id}`}
                      name="pricingMode"
                      defaultValue={c.pricingMode ?? ""}
                      className="h-11 rounded-lg border border-input bg-card px-3 text-body"
                    >
                      <option value="">Ikuti aturan global</option>
                      <option value="PERCENT">Markup persen</option>
                      <option value="FIXED">Markup rupiah tetap</option>
                    </select>
                  </div>
                  <div className="flex w-40 flex-col gap-1">
                    <label htmlFor={`nilai-${c.id}`} className="text-caption text-muted-foreground">
                      Nilai (% atau Rp)
                    </label>
                    <Input
                      id={`nilai-${c.id}`}
                      name="pricingValue"
                      inputMode="decimal"
                      maxLength={12}
                      defaultValue={
                        c.pricingValue == null
                          ? ""
                          : c.pricingMode === "PERCENT"
                            ? bpsToPercent(c.pricingValue)
                            : c.pricingValue.toString()
                      }
                    />
                  </div>
                  <Button type="submit" variant="outline" className="ml-auto">
                    Simpan
                  </Button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TierField({
  id,
  label,
  value,
  prefix,
  suffix,
}: {
  id: string;
  label: string;
  value: string;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-caption text-muted-foreground">
        {label}
      </label>
      <div className="flex items-center gap-1">
        {prefix ? <span className="text-caption text-muted-foreground">{prefix}</span> : null}
        <Input
          id={id}
          name={id}
          defaultValue={value}
          inputMode="decimal"
          maxLength={11}
          className={suffix ? "w-20" : "w-32"}
          required
        />
        {suffix ? <span className="text-caption text-muted-foreground">{suffix}</span> : null}
      </div>
    </div>
  );
}

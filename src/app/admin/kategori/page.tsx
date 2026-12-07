import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/lib/auth/session";
import { listAdminCategories } from "@/lib/catalog/admin-queries";
import { getFxStatus, isFxAuto } from "@/lib/catalog/fx";
import { getPricingConfig, latestFxRate } from "@/lib/catalog/settings";
import { formatDateTimeWib } from "@/lib/format";
import { formatRupiah } from "@/lib/format";
import { refreshFxAction, setUsdRateAction, updateCategoryAction } from "../produk/actions";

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
  const globalRule =
    config.defaultRule.mode === "PERCENT"
      ? `markup ${bpsToPercent(config.defaultRule.value)}%`
      : `markup ${formatRupiah(config.defaultRule.value)}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Kategori &amp; aturan harga</h1>
        <p className="max-w-3xl text-body text-muted-foreground">
          Aturan global: {globalRule}, dibulatkan ke atas {formatRupiah(config.roundingStep)}, margin minimum{" "}
          {formatRupiah(config.minMargin)} di atas modal + biaya QRIS. Aturan kategori menggantikan aturan
          global dan berlaku pada sinkronisasi berikutnya.
        </p>
      </div>

      {pesan === "kurs-disimpan" ? (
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

      <section
        aria-labelledby="kurs"
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="kurs" className="text-h3">
              Kurs USD → IDR{" "}
              <Badge variant={fxAuto ? "success" : "outline"}>{fxAuto ? "Otomatis" : "Manual"}</Badge>
            </h2>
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
          className="flex flex-wrap items-end gap-3 border-t border-border pt-4"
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

      {categories.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Kategori dibuat otomatis saat sinkronisasi supplier pertama.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {categories.map((c) => (
            <li key={c.id} className="rounded-lg border border-border bg-card p-4">
              <form action={updateCategoryAction} className="flex flex-col gap-4">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="back" value="/admin/kategori" />
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-h3">{c.name}</h2>
                  <span className="text-caption text-muted-foreground">{c.productCount} produk</span>
                  {c.isBlocked ? <Badge variant="warning">Diblokir</Badge> : null}
                  {c.isFeatured ? <Badge variant="accent">Unggulan</Badge> : null}
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-body">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="isActive"
                      defaultChecked={c.isActive}
                      className="size-5 accent-primary"
                    />
                    Tampil di katalog
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="isFeatured"
                      defaultChecked={c.isFeatured}
                      className="size-5 accent-primary"
                    />
                    Kategori unggulan di beranda
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="isBlocked"
                      defaultChecked={c.isBlocked}
                      className="size-5 accent-primary"
                      aria-describedby={`blok-${c.id}`}
                    />
                    Blokir kategori
                  </label>
                </div>
                <p id={`blok-${c.id}`} className="-mt-2 text-caption text-muted-foreground">
                  Memblokir menolak semua produk di kategori ini, termasuk yang masuk dari sinkronisasi
                  berikutnya.
                </p>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`mode-${c.id}`} className="text-caption text-muted-foreground">
                      Aturan harga
                    </label>
                    <select
                      id={`mode-${c.id}`}
                      name="pricingMode"
                      defaultValue={c.pricingMode ?? ""}
                      className="h-11 rounded-md border border-input bg-card px-3 text-body"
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
                  <Button type="submit" variant="secondary">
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

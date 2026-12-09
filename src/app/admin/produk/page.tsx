import { RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
import { AdminEmpty, AdminHeader, AdminSearch, AdminTabs } from "@/components/admin/ui";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { can } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/session";
import {
  adminProductCounts,
  lastSyncRun,
  listAdminProducts,
  parseAdminFilter,
  type AdminFilter,
} from "@/server/catalog/admin-queries";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { presentName } from "@/server/catalog/present";
import { getSupplierAdapter } from "@/server/supplier/registry";
import { SupplierError, type SupplierAdapter } from "@/server/supplier/types";
import { cn } from "@/shared/utils";
import { curateProductsAction, reviewPriceAction, syncNowAction } from "./actions";

export const metadata: Metadata = { title: "Kurasi produk" };

// Sinkronisasi manual berjalan sebagai Server Action di halaman ini.
export const maxDuration = 60;

const TABS: Array<{ key: AdminFilter; label: string }> = [
  { key: "DRAFT", label: "Menunggu kurasi" },
  { key: "harga", label: "Review harga" },
  { key: "APPROVED", label: "Aktif" },
  { key: "INACTIVE", label: "Nonaktif" },
  { key: "REJECTED", label: "Ditolak" },
];

const NOTICES: Record<string, { tone: "success" | "warning"; text: (n: number) => string }> = {
  disetujui: { tone: "success", text: (n) => `${n} produk disetujui dan tampil di katalog.` },
  sebagian: {
    tone: "warning",
    text: (n) =>
      `${n} produk disetujui. Sebagian dilewati (sudah aktif, berubah, atau harga di bawah minimum).`,
  },
  ditolak: { tone: "success", text: (n) => `${n} produk ditolak.` },
  dinonaktifkan: { tone: "success", text: (n) => `${n} produk dinonaktifkan.` },
  "harga-disetujui": { tone: "success", text: () => "Harga baru disetujui." },
  "harga-ditolak": {
    tone: "success",
    text: () => "Harga baru ditolak; produk dinonaktifkan dengan harga lama.",
  },
  kosong: { tone: "warning", text: () => "Pilih minimal satu produk." },
  alasan: {
    tone: "warning",
    text: () => "Tulis alasan (minimal 3 karakter) untuk menolak atau menonaktifkan.",
  },
  "sinkron-selesai": { tone: "success", text: (n) => `Sinkronisasi selesai: ${n} item diproses.` },
  "sinkron-lanjut": {
    tone: "warning",
    text: (n) => `${n} item diproses. Katalog supplier belum habis; tekan Sinkronkan lagi untuk melanjutkan.`,
  },
  "sinkron-berjalan": {
    tone: "warning",
    text: () => "Sinkronisasi lain sedang berjalan. Tunggu sebentar, lalu muat ulang halaman.",
  },
  "sinkron-gagal": { tone: "warning", text: () => "Sinkronisasi gagal. Detail tercatat di log." },
  "kurs-kosong": {
    tone: "warning",
    text: () => "Isi kurs USD→IDR dulu di halaman Kategori & harga; harga supplier dalam USD.",
  },
  "tanpa-supplier": {
    tone: "warning",
    text: () => "Belum ada supplier yang terhubung. Adapter HStockPlus aktif setelah API key dipasang.",
  },
  gagal: { tone: "warning", text: () => "Aksi tidak bisa dijalankan. Muat ulang halaman dan coba lagi." },
};

export default function AdminProductsPage({ searchParams }: PageProps<"/admin/produk">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminProducts searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminProducts({ searchParams }: Pick<PageProps<"/admin/produk">, "searchParams">) {
  const user = await requirePermission("catalog.manage");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const filter = parseAdminFilter(one(sp.status));
  const q = one(sp.q)?.slice(0, 80);
  const page = Number(one(sp.hal)) || 1;
  // Default: sembunyikan produk yang tidak bisa dijual (stok habis / pengiriman manual).
  const showAll = one(sp.semua) === "1";
  const notice = NOTICES[one(sp.pesan) ?? ""];
  const n = Number(one(sp.n)) || 0;

  const [counts, result, lastRun] = await Promise.all([
    adminProductCounts(),
    listAdminProducts({ filter, q, page, sellableOnly: !showAll }),
    lastSyncRun(),
  ]);
  const adapter = getSupplierAdapter();
  const hasSupplier = adapter !== null;
  const connection = adapter ? await supplierStatus(adapter) : null;
  const canPrice = can(user.role, "pricing.manage");

  const href = (over: { status?: AdminFilter; hal?: number; semua?: boolean }) => {
    const p = new URLSearchParams();
    p.set("status", over.status ?? filter);
    if (q && !over.status) p.set("q", q);
    if (over.semua ?? showAll) p.set("semua", "1");
    if (over.hal && over.hal > 1) p.set("hal", String(over.hal));
    return `/admin/produk?${p}`;
  };
  const back = href({ hal: page });

  return (
    <div className="flex flex-col gap-6">
      <AdminHeader
        title="Kurasi produk"
        description={
          <>
            Produk baru dari supplier masuk sebagai draft dan baru tampil setelah disetujui. Judul, poin
            &ldquo;Yang kamu dapat&rdquo;, dan deskripsi bisa diedit per produk; suntingan manual tidak
            ditimpa sinkronisasi.
          </>
        }
        actions={
          <form
            action={syncNowAction}
            className="flex items-center gap-3 rounded-xl border border-garis bg-card py-2 pr-2 pl-3.5"
          >
            <input type="hidden" name="back" value={back} />
            <span className="flex flex-col text-caption leading-snug">
              <span className="flex items-center gap-1.5 font-semibold">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full",
                    connection?.ok ? "bg-hijau-daun" : connection ? "bg-destructive" : "bg-tinta-redup/40",
                  )}
                />
                <span className={connection && !connection.ok ? "text-destructive" : ""}>
                  {connection?.text ?? "Supplier belum terhubung"}
                </span>
              </span>
              <span className="text-muted-foreground">
                {lastRun
                  ? `Sinkron terakhir ${formatDateTimeWib(lastRun.startedAt)}, ${lastRun.status === "SUCCEEDED" ? "berhasil" : lastRun.status === "RUNNING" ? "berjalan" : "gagal"}`
                  : hasSupplier
                    ? "Belum pernah disinkronkan"
                    : "Hubungkan supplier di pengaturan"}
              </span>
            </span>
            <Button type="submit" size="sm" disabled={!hasSupplier}>
              <RefreshCw aria-hidden="true" /> Sinkronkan
            </Button>
          </form>
        }
      />

      {notice ? (
        <Alert variant={notice.tone === "success" ? "success" : "warning"} role="status">
          {notice.text(n)}
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3">
        <AdminTabs
          label="Status produk"
          items={TABS.map((t) => ({
            href: href({ status: t.key }),
            label: t.label,
            active: filter === t.key,
            count: counts[t.key],
            attention: t.key === "DRAFT" || t.key === "harga",
          }))}
        />
        <AdminSearch
          action="/admin/produk"
          label="Cari nama produk atau ID supplier"
          placeholder="Nama produk atau ID supplier"
          defaultValue={q}
          maxLength={80}
          hidden={{ status: filter, semua: showAll ? "1" : undefined }}
        />
        <p className="text-caption text-muted-foreground">
          {showAll ? (
            <>
              Menampilkan semua produk, termasuk yang stoknya habis atau dikirim manual (tidak tampil di
              toko).{" "}
              <Link
                href={href({ hal: 1, semua: false })}
                className="font-semibold text-hijau-kedai hover:underline"
              >
                Hanya yang bisa dijual
              </Link>
            </>
          ) : (
            <>
              Hanya produk yang bisa dijual (stok ada, pengiriman otomatis).
              {result.hidden > 0 ? (
                <>
                  {" "}
                  {result.hidden} lainnya disembunyikan.{" "}
                  <Link
                    href={href({ hal: 1, semua: true })}
                    className="font-semibold text-hijau-kedai hover:underline"
                  >
                    Tampilkan semua
                  </Link>
                </>
              ) : null}
            </>
          )}
        </p>
      </div>

      {result.items.length === 0 ? (
        <AdminEmpty
          title={filter === "DRAFT" ? "Tidak ada produk yang menunggu kurasi." : "Tidak ada produk di sini."}
          body={
            q
              ? `Pencarian: “${q}”.`
              : filter === "DRAFT"
                ? "Produk baru muncul di sini setelah sinkronisasi supplier."
                : undefined
          }
        />
      ) : filter === "harga" ? (
        <PriceReviewTable items={result.items} back={back} canPrice={canPrice} />
      ) : (
        <CurationTable items={result.items} back={back} filter={filter} />
      )}

      <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(p) => href({ hal: p })} />
    </div>
  );
}

/** Cek koneksi supplier lewat saldo (endpoint balance tidak dibatasi laju). */
async function supplierStatus(adapter: SupplierAdapter): Promise<{ ok: boolean; text: string }> {
  try {
    const b = await adapter.getBalance();
    return { ok: true, text: `${adapter.name} terhubung · saldo ${b.currency} ${b.amount}` };
  } catch (error) {
    unstable_rethrow(error);
    const reason = error instanceof SupplierError ? error.message : "gagal terhubung";
    return { ok: false, text: `${adapter.name} tidak terhubung: ${reason}` };
  }
}

const SOURCE_LABEL = { SUPPLIER: "Teks asli", AI: "AI", MANUAL: "Manual" } as const;

function ContentBadge({ source }: { source: keyof typeof SOURCE_LABEL }) {
  return (
    <Badge variant={source === "SUPPLIER" ? "outline" : source === "AI" ? "success" : "accent"}>
      {SOURCE_LABEL[source]}
    </Badge>
  );
}

type Item = Awaited<ReturnType<typeof listAdminProducts>>["items"][number];

function costOf(item: Item) {
  const sp = item.supplierProducts[0];
  return sp?.costIdr ?? null;
}

function SupplierCell({ item }: { item: Item }) {
  const sp = item.supplierProducts[0];
  if (!sp) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-col">
      <span className="font-mono text-caption">
        {sp.supplier.code}:{sp.externalId}
      </span>
      <span className="text-caption text-muted-foreground">
        {sp.supplierCurrency === "IDR"
          ? formatRupiah(sp.costIdr ?? 0n)
          : `${sp.supplierCurrency} ${sp.supplierPrice.toString()} ≈ ${sp.costIdr ? formatRupiah(sp.costIdr) : "?"}`}
        {sp.isAvailable ? "" : ", stok habis"}
      </span>
    </div>
  );
}

function CurationTable({ items, back, filter }: { items: Item[]; back: string; filter: AdminFilter }) {
  return (
    <form action={curateProductsAction} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <div className="overflow-x-auto rounded-xl border border-garis bg-card">
        <table className="kd-tabel min-w-[760px]">
          <caption className="sr-only">Daftar produk</caption>
          <thead>
            <tr>
              <th scope="col" className="w-10 px-3 py-2">
                <span className="sr-only">Pilih</span>
              </th>
              <th scope="col" className="px-3 py-2">
                Produk
              </th>
              <th scope="col" className="px-3 py-2">
                Supplier / modal
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Harga jual
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Margin
              </th>
              <th scope="col" className="px-3 py-2">
                Catatan
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const cost = costOf(item);
              return (
                <tr key={item.id} className="align-top">
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      name="id"
                      value={item.id}
                      aria-label={`Pilih ${item.name}`}
                      className="size-5 accent-primary"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-col gap-0.5">
                      <Link href={`/admin/produk/${item.id}`}>{presentName(item.name).title}</Link>
                      <span className="flex flex-wrap items-center gap-x-2 text-caption text-muted-foreground">
                        <ContentBadge source={item.contentSource} />
                        {item.category?.name ?? "Tanpa kategori"}
                        {item.category?.isBlocked ? " (diblokir)" : ""}
                        {item.status === "APPROVED" ? (
                          <Link href={`/produk/${item.slug}`} className="font-medium" target="_blank">
                            Lihat di toko
                          </Link>
                        ) : null}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <SupplierCell item={item} />
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatRupiah(item.sellingPrice)}</td>
                  <td
                    className={cn(
                      "text-right tabular-nums",
                      cost !== null && item.sellingPrice - cost < 0n ? "text-destructive" : "text-hijau-daun",
                    )}
                  >
                    {cost !== null ? formatRupiah(item.sellingPrice - cost) : "—"}
                  </td>
                  <td className="px-3 py-3 text-caption text-muted-foreground">
                    {item.pendingSellingPrice ? (
                      <Badge variant="warning">Harga baru {formatRupiah(item.pendingSellingPrice)}</Badge>
                    ) : null}
                    {item.reviewReason ? <p>{item.reviewReason}</p> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <fieldset className="z-10 sm:sticky sm:bottom-3 flex flex-col gap-2 rounded-xl bg-hijau-tua p-3 text-krem shadow-angkat sm:p-4">
        <legend className="sr-only">Aksi untuk produk terpilih</legend>
        <p className="text-caption font-semibold text-krem/80">Aksi untuk produk yang dicentang</p>
        <div className="flex flex-wrap items-end gap-2">
          {filter !== "APPROVED" ? (
            <Button
              type="submit"
              name="intent"
              value="approve"
              className="bg-kunyit text-tinta hover:bg-kunyit/90"
            >
              Setujui
            </Button>
          ) : null}
          <div className="flex min-w-56 flex-1 flex-col gap-1">
            <label htmlFor="alasan" className="sr-only">
              Alasan (wajib untuk menolak / menonaktifkan)
            </label>
            <Input
              id="alasan"
              name="reason"
              maxLength={300}
              placeholder="Alasan menolak / menonaktifkan (wajib)"
              className="border-putih/20 bg-putih/10 text-putih placeholder:text-krem/60"
            />
          </div>
          {filter !== "INACTIVE" ? (
            <Button
              type="submit"
              name="intent"
              value="deactivate"
              variant="outline"
              className="border-putih/30 bg-transparent text-krem hover:bg-putih/10 hover:text-putih"
            >
              Nonaktifkan
            </Button>
          ) : null}
          {filter !== "REJECTED" ? (
            <Button type="submit" name="intent" value="reject" variant="destructive">
              Tolak
            </Button>
          ) : null}
        </div>
      </fieldset>
    </form>
  );
}

function PriceReviewTable({ items, back, canPrice }: { items: Item[]; back: string; canPrice: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const cost = costOf(item);
        const next = item.pendingSellingPrice ?? item.sellingPrice;
        const change =
          item.sellingPrice > 0n ? Number(((next - item.sellingPrice) * 1000n) / item.sellingPrice) / 10 : 0;
        return (
          <li
            key={item.id}
            className="flex flex-col gap-4 rounded-xl border border-kunyit/60 bg-card p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <Link href={`/admin/produk/${item.id}`} className="text-label font-semibold hover:underline">
                  {presentName(item.name).title}
                </Link>
                <SupplierCell item={item} />
              </div>
              <div className="text-right">
                <p className="flex items-baseline justify-end gap-2 tabular-nums">
                  <span className="text-body text-muted-foreground line-through">
                    {formatRupiah(item.sellingPrice)}
                  </span>
                  <strong className="text-h3">{formatRupiah(next)}</strong>
                </p>
                <p className="text-caption">
                  <span className={cn("font-semibold", change > 0 ? "text-warning" : "text-hijau-daun")}>
                    {change > 0 ? "+" : ""}
                    {change}%
                  </span>{" "}
                  <span className="text-muted-foreground">
                    margin baru {cost !== null ? formatRupiah(next - cost) : "—"}
                  </span>
                </p>
              </div>
            </div>
            {canPrice ? (
              <form
                action={reviewPriceAction}
                className="flex flex-wrap items-end gap-3 border-t border-dashed border-garis pt-4"
              >
                <input type="hidden" name="back" value={back} />
                <input type="hidden" name="id" value={item.id} />
                <Button type="submit" name="intent" value="approve">
                  Setujui harga baru
                </Button>
                <div className="flex min-w-56 flex-1 flex-col gap-1">
                  <label htmlFor={`alasan-${item.id}`} className="text-caption text-muted-foreground">
                    Alasan menolak
                  </label>
                  <Input id={`alasan-${item.id}`} name="reason" maxLength={300} />
                </div>
                <Button type="submit" name="intent" value="reject" variant="outline">
                  Tolak &amp; nonaktifkan
                </Button>
              </form>
            ) : (
              <p className="text-caption text-muted-foreground">Butuh hak akses pengaturan harga.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

import { RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Pagination } from "@/components/catalog/pagination";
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
import { LocalizeAllButton } from "@/components/admin/localize-all-button";
import { countPendingLocalization } from "@/server/catalog/localize";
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

  const [counts, result, lastRun, pendingLocalization] = await Promise.all([
    adminProductCounts(),
    listAdminProducts({ filter, q, page, sellableOnly: !showAll }),
    lastSyncRun(),
    countPendingLocalization(),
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Kurasi produk</h1>
          <p className="text-body text-muted-foreground">
            Produk baru dari supplier masuk sebagai draft dan baru tampil setelah disetujui.
          </p>
        </div>
        <form action={syncNowAction} className="flex flex-col items-end gap-1">
          <input type="hidden" name="back" value={back} />
          <Button type="submit" variant="outline" disabled={!hasSupplier}>
            <RefreshCw aria-hidden="true" /> Sinkronkan sekarang
          </Button>
          {connection ? (
            <span
              className={cn("text-caption", connection.ok ? "text-muted-foreground" : "text-destructive")}
            >
              {connection.text}
            </span>
          ) : null}
          <span className="text-caption text-muted-foreground">
            {lastRun
              ? `Terakhir: ${formatDateTimeWib(lastRun.startedAt)} · ${lastRun.status === "SUCCEEDED" ? "berhasil" : lastRun.status === "RUNNING" ? "berjalan" : "gagal"}`
              : hasSupplier
                ? "Belum pernah disinkronkan"
                : "Supplier belum terhubung"}
          </span>
        </form>
      </div>

      {notice ? (
        <Alert variant={notice.tone === "success" ? "success" : "warning"} role="status">
          {notice.text(n)}
        </Alert>
      ) : null}

      <section
        aria-labelledby="terjemahan"
        className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4"
      >
        <h2 id="terjemahan" className="text-h3">
          Judul &amp; deskripsi Bahasa Indonesia
        </h2>
        <p className="max-w-3xl text-caption text-muted-foreground">
          AI menulis ulang judul, poin &ldquo;Yang kamu dapat&rdquo;, dan deskripsi dari teks supplier (hanya
          produk yang bisa dijual). Hasilnya bisa kamu edit per produk; suntingan manual tidak akan ditimpa.
          Produk baru juga diterjemahkan otomatis setiap malam.
        </p>
        <LocalizeAllButton pending={pendingLocalization} />
      </section>

      <nav aria-label="Status produk" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex gap-1 border-b border-border">
          {TABS.map((t) => (
            <li key={t.key}>
              <Link
                href={href({ status: t.key })}
                aria-current={filter === t.key ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 text-label",
                  filter === t.key
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                <span className="rounded-sm bg-secondary px-1.5 text-caption">{counts[t.key]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form action="/admin/produk" className="flex max-w-md gap-2" role="search">
        <input type="hidden" name="status" value={filter} />
        {showAll ? <input type="hidden" name="semua" value="1" /> : null}
        <label htmlFor="cari-admin" className="sr-only">
          Cari nama produk atau ID supplier
        </label>
        <Input
          id="cari-admin"
          name="q"
          defaultValue={q}
          placeholder="Nama produk atau ID supplier"
          maxLength={80}
        />
        <Button type="submit" variant="secondary">
          Cari
        </Button>
      </form>

      <p className="-mt-2 text-caption text-muted-foreground">
        {showAll ? (
          <>
            Menampilkan semua produk, termasuk yang stoknya habis atau dikirim manual (tidak tampil di toko).{" "}
            <Link href={href({ hal: 1, semua: false })} className="text-primary underline">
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
                <Link href={href({ hal: 1, semua: true })} className="text-primary underline">
                  Tampilkan semua
                </Link>
              </>
            ) : null}
          </>
        )}
      </p>

      {result.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card px-4 py-10 text-center text-body text-muted-foreground">
          Tidak ada produk di sini.
        </p>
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
      <span className="font-mono text-kode">
        {sp.supplier.code}:{sp.externalId}
      </span>
      <span className="text-caption text-muted-foreground">
        {sp.supplierCurrency === "IDR"
          ? formatRupiah(sp.costIdr ?? 0n)
          : `${sp.supplierCurrency} ${sp.supplierPrice.toString()} ≈ ${sp.costIdr ? formatRupiah(sp.costIdr) : "?"}`}
        {sp.isAvailable ? "" : " · stok habis"}
      </span>
    </div>
  );
}

function CurationTable({ items, back, filter }: { items: Item[]; back: string; filter: AdminFilter }) {
  return (
    <form action={curateProductsAction} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[760px] text-left text-body">
          <caption className="sr-only">Daftar produk</caption>
          <thead className="border-b border-border text-caption text-muted-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2">
                <span className="sr-only">Pilih</span>
              </th>
              <th scope="col" className="px-3 py-2">
                Produk
              </th>
              <th scope="col" className="px-3 py-2">
                Supplier · modal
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
          <tbody className="divide-y divide-border">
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
                      <Link href={`/admin/produk/${item.id}`} className="text-label hover:underline">
                        {presentName(item.name).title}
                      </Link>
                      <span className="flex flex-wrap items-center gap-x-2 text-caption text-muted-foreground">
                        <ContentBadge source={item.contentSource} />
                        {item.category?.name ?? "Tanpa kategori"}
                        {item.category?.isBlocked ? " (diblokir)" : ""}
                        {item.status === "APPROVED" ? (
                          <Link href={`/produk/${item.slug}`} className="underline" target="_blank">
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
                  <td className="px-3 py-3 text-right tabular-nums">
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

      <fieldset className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
        <legend className="px-1 text-label">Aksi untuk produk terpilih</legend>
        <div className="flex flex-wrap items-end gap-3">
          {filter !== "APPROVED" ? (
            <Button type="submit" name="intent" value="approve">
              Setujui
            </Button>
          ) : null}
          <div className="flex min-w-64 flex-1 flex-col gap-1">
            <label htmlFor="alasan" className="text-caption text-muted-foreground">
              Alasan (wajib untuk menolak / menonaktifkan)
            </label>
            <Input id="alasan" name="reason" maxLength={300} placeholder="Mis. produk melanggar kebijakan" />
          </div>
          {filter !== "INACTIVE" ? (
            <Button type="submit" name="intent" value="deactivate" variant="outline">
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
          <li key={item.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <Link href={`/admin/produk/${item.id}`} className="text-label hover:underline">
                  {presentName(item.name).title}
                </Link>
                <SupplierCell item={item} />
              </div>
              <div className="text-right">
                <p className="text-body tabular-nums">
                  {formatRupiah(item.sellingPrice)} → <strong>{formatRupiah(next)}</strong>
                </p>
                <p className="text-caption text-muted-foreground">
                  {change > 0 ? "+" : ""}
                  {change}% · margin baru {cost !== null ? formatRupiah(next - cost) : "—"}
                </p>
              </div>
            </div>
            {canPrice ? (
              <form action={reviewPriceAction} className="flex flex-wrap items-end gap-3">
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

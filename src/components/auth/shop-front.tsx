import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { ProductLogo } from "@/components/catalog/product-logo";
import { getPublicLoyaltyConfig } from "@/server/account/loyalty";
import { brandFor } from "@/server/catalog/brands";
import { presentCategory } from "@/server/catalog/present";
import { getHomeSections } from "@/server/catalog/queries";
import { formatRupiah } from "@/shared/format";
import { cn } from "@/shared/utils";

/**
 * Kerangka halaman masuk/daftar: tampak depan kedai di kiri (tenda bergaris + isi panel),
 * form di kanan. Di HP tenda & logo di atas, form di bawahnya.
 */
export function AuthShell({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  return (
    <main
      id="konten"
      className="relative flex flex-1 flex-col lg:grid lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
    >
      {/* Tenda bergaris membentang di atas seluruh halaman: toko di kiri, meja kasir (form) di kanan. */}
      <div
        aria-hidden="true"
        className="kd-tenda-belang pointer-events-none absolute inset-x-0 top-0 z-10 drop-shadow-[0_6px_0_rgb(0_0_0/0.18)]"
      />
      <aside className="relative flex flex-col bg-hijau-kedai pt-[72px] text-putih">
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-6 pb-10 pt-4 lg:px-12 lg:pb-12">
          <div className="flex items-start justify-between gap-4">
            <Link
              href="/"
              aria-label="Kedai Digi, ke beranda"
              className="rounded-md focus-visible:outline-2 focus-visible:outline-kunyit"
            >
              <Logo variant="reverse" height={34} priority />
            </Link>
            {/* Papan gantung */}
            <div aria-hidden="true" className="relative z-20 -mt-4 hidden origin-top rotate-3 sm:block">
              <span className="absolute -top-3 left-4 h-4 w-px bg-putih/50" />
              <span className="absolute -top-3 right-4 h-4 w-px bg-putih/50" />
              <span className="block rounded-md border-2 border-tinta/80 bg-krem px-3 py-1.5 text-label font-extrabold text-tinta shadow-kartu">
                Buka 24 jam
              </span>
            </div>
          </div>
          <div className="hidden flex-1 flex-col justify-center lg:flex">{panel}</div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col items-center px-4 py-10 lg:justify-center lg:px-12 lg:pt-[112px]">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}

/** Etalase: rak berisi logo merek dari kategori yang benar-benar dijual. */
export function ShopShelves() {
  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-sm text-h2 leading-tight text-balance">
        Raknya sudah terisi. Tinggal masuk dan pilih.
      </p>
      <Suspense fallback={<Shelves items={[]} />}>
        <ShelvesData />
      </Suspense>
    </div>
  );
}

async function ShelvesData() {
  await connection();
  const { categories } = await getHomeSections().catch(() => ({
    categories: [] as { name: string; slug: string; productCount: number }[],
  }));
  const items = [...categories]
    .sort(
      (a, b) =>
        Number(Boolean(brandFor(b.name))) - Number(Boolean(brandFor(a.name))) ||
        b.productCount - a.productCount,
    )
    .slice(0, 8)
    .map((c) => ({ name: c.name, label: presentCategory(c.name), count: c.productCount }));
  return <Shelves items={items} />;
}

const TILT = ["-rotate-3", "rotate-2", "-rotate-1", "rotate-3"];

function Shelves({ items }: { items: { name: string; label: string; count: number }[] }) {
  const rows = [items.slice(0, 4), items.slice(4, 8)];
  return (
    <div className="flex flex-col gap-7" aria-label="Contoh isi toko">
      {rows.map((row, r) => (
        <div key={r}>
          <div className="grid grid-cols-4 items-end gap-4 px-3">
            {Array.from({ length: 4 }, (_, i) => row[i]).map((it, i) =>
              it ? (
                <div key={it.name} className="flex justify-center">
                  <ProductLogo category={it.name} size="lg" className="shadow-[0_6px_10px_rgb(0_0_0/0.25)]" />
                </div>
              ) : (
                <div
                  key={`kosong-${i}`}
                  className="mx-auto size-16 rounded-xl border-2 border-dashed border-putih/15"
                />
              ),
            )}
          </div>
          {/* Papan rak */}
          <div className="mt-1 h-3 rounded-sm bg-hijau-tua shadow-[inset_0_2px_0_rgb(255_255_255/0.12),0_6px_0_rgb(0_0_0/0.15)]" />
          <div className="grid grid-cols-4 gap-4 px-3">
            {Array.from({ length: 4 }, (_, i) => row[i]).map((it, i) => (
              <div key={it?.name ?? `t-${i}`} className="flex justify-center">
                {it ? (
                  <span
                    className={cn(
                      "-mt-0.5 origin-top rounded-b-md bg-krem px-2 pb-1 pt-1.5 text-center text-caption font-semibold leading-tight text-tinta shadow-kartu",
                      TILT[(i + r) % TILT.length],
                    )}
                  >
                    {it.label}
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      {it.count} produk
                    </span>
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Kartu langganan kosong untuk halaman daftar: cap pertama menunggu. */
export function EmptyMemberCard() {
  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-sm text-h2 leading-tight text-balance">Setiap pembeli dapat kartu langganan.</p>
      <Suspense fallback={<StampCard first={null} levels={5} />}>
        <EmptyMemberCardData />
      </Suspense>
    </div>
  );
}

async function EmptyMemberCardData() {
  await connection();
  const config = await getPublicLoyaltyConfig().catch(() => null);
  const first = config?.enabled ? config.levels[0] : undefined;
  return (
    <StampCard
      first={
        first
          ? { name: first.name, minSpent: formatRupiah(first.minSpent), pct: first.discountBps / 100 }
          : null
      }
      levels={config?.levels.length ?? 5}
    />
  );
}

function StampCard({
  first,
  levels,
}: {
  first: { name: string; minSpent: string; pct: number } | null;
  levels: number;
}) {
  return (
    <div className="relative max-w-md -rotate-2 rounded-xl bg-krem p-6 text-tinta shadow-[0_18px_40px_rgb(0_0_0/0.3)]">
      <span
        aria-hidden="true"
        className="absolute right-5 top-5 size-3 rounded-full bg-hijau-kedai ring-2 ring-garis"
      />
      <p className="text-caption text-muted-foreground">Kartu langganan milik kamu</p>
      <p className="mt-1 text-h1 leading-none text-hijau-kedai">Pembeli baru</p>
      <div className="mt-6 flex items-center" aria-hidden="true">
        {Array.from({ length: levels }, (_, i) => (
          <div key={i} className="flex flex-1 items-center last:flex-none">
            <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-dashed border-muted-foreground/40 text-h3 font-extrabold text-muted-foreground">
              {i + 1}
            </span>
            {i < levels - 1 ? <span className="mx-1 h-1.5 flex-1 rounded-full bg-garis" /> : null}
          </div>
        ))}
      </div>
      <p className="mt-6 rounded-lg border border-garis bg-card px-4 py-3 text-body">
        {first ? (
          <>
            Cap pertama, <strong>{first.name}</strong>, didapat setelah belanja {first.minSpent}: diskon{" "}
            {first.pct}% untuk semua produk.
          </>
        ) : (
          "Kumpulkan cap dengan berbelanja; tiap level memberi diskon untuk semua produk."
        )}
      </p>
    </div>
  );
}

import { BadgePercent, ChevronDown, Receipt, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MemberCard } from "@/components/account/member-card";
import { LevelLadder } from "@/components/catalog/level-ladder";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { Button } from "@/components/ui/button";
import { getPublicLoyaltyConfig, getUserLoyalty } from "@/server/account/loyalty";
import { isStaff } from "@/server/auth/permissions";
import { getCurrentUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { getHomeSections } from "@/server/catalog/queries";
import { formatRupiah } from "@/shared/format";
import { formatPercentBps, toLevelDto } from "@/shared/loyalty";

export const metadata: Metadata = {
  title: "Level pembeli",
  description:
    "Makin sering belanja di Kedai Digi, makin besar diskon untuk semua produk. Lima level, potongan otomatis di checkout.",
  alternates: { canonical: "/level" },
};

const CARA = [
  {
    icon: Receipt,
    title: "Belanja seperti biasa",
    body: "Setiap pesanan yang selesai menambah total belanjamu. Bayar pakai saldo atau QRIS sama saja.",
  },
  {
    icon: BadgePercent,
    title: "Naik level otomatis",
    body: "Begitu total belanja melewati ambang, level baru langsung berlaku di checkout berikutnya.",
  },
  {
    icon: ShieldCheck,
    title: "Diskon tanpa kode voucher",
    body: "Potongan dihitung sendiri untuk semua produk dan tertulis di struk serta invoice.",
  },
];

const TANYA = [
  {
    q: "Apa yang dihitung sebagai total belanja?",
    a: "Nilai pesanan yang selesai (termasuk yang selesai sebagian), dikurangi refund yang sudah dikembalikan ke saldo. Pesanan gagal, dibatalkan, atau masih diproses belum dihitung.",
  },
  {
    q: "Apakah level bisa turun?",
    a: "Level dihitung ulang dari total belanja bersihmu. Kalau ada pesanan yang di-refund, total belanjanya berkurang, jadi level bisa ikut menyesuaikan.",
  },
  {
    q: "Kenapa potongan di produk tertentu lebih kecil?",
    a: "Untuk beberapa produk dengan margin tipis, potongan dibatasi supaya harganya tetap bisa kami layani. Harga akhir selalu tampil sebelum kamu membayar.",
  },
  {
    q: "Apakah diskon berlaku untuk bayar QRIS langsung?",
    a: "Ya. Potongan level berlaku untuk bayar pakai saldo maupun QRIS langsung.",
  },
];

export default function LevelPage() {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 pb-16 pt-10">
        <div className="flex flex-col gap-3">
          <Breadcrumbs items={[{ href: "/", label: "Beranda" }, { label: "Level pembeli" }]} path="/level" />
          <h1 className="max-w-3xl text-h1 text-balance sm:text-display sm:leading-[1.05]">
            Makin sering belanja, makin murah semua produk.
          </h1>
          <Suspense fallback={<p className="h-6" aria-hidden="true" />}>
            <Intro />
          </Suspense>
        </div>

        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-card" aria-hidden="true" />}>
          <YourLevel />
        </Suspense>

        <section aria-labelledby="tangga" className="flex flex-col gap-6">
          <h2 id="tangga" className="text-h2">
            Lima level, pilih untuk lihat harganya
          </h2>
          <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-card" aria-hidden="true" />}>
            <Ladder />
          </Suspense>
        </section>

        <section aria-labelledby="cara" className="flex flex-col gap-6">
          <h2 id="cara" className="text-h2">
            Cara kerjanya
          </h2>
          <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {CARA.map((c, i) => (
              <li key={c.title} className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-kartu">
                <span className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-xl bg-hijau-kedai text-kunyit">
                    <c.icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="text-caption font-semibold text-muted-foreground">Langkah {i + 1}</span>
                </span>
                <span className="text-h3">{c.title}</span>
                <span className="text-body text-muted-foreground">{c.body}</span>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="tanya"
          className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
        >
          <div className="flex flex-col gap-2">
            <h2 id="tanya" className="text-h2">
              Pertanyaan soal level
            </h2>
            <p className="text-body text-muted-foreground">
              Masih ada yang belum jelas?{" "}
              <Link href="/dashboard/bantuan/baru" className="font-semibold text-primary hover:underline">
                Tanya lewat tiket
              </Link>
              .
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {TANYA.map(({ q, a }) => (
              <details
                key={q}
                className="kd-accordion group rounded-lg border border-border bg-card transition-colors open:border-primary"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-lg p-4 text-label marker:hidden hover:text-primary [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDown
                    aria-hidden="true"
                    className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 group-open:text-primary"
                  />
                </summary>
                <p className="px-4 pb-4 text-body text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </Storefront>
  );
}

async function Intro() {
  await connection();
  const config = await getPublicLoyaltyConfig();
  const top = config.levels.at(-1);
  return (
    <p className="max-w-2xl text-body-lg text-muted-foreground">
      {config.enabled && top
        ? `Setiap pembeli punya level. Diskonnya berlaku untuk semua produk, otomatis di checkout, sampai ${formatPercentBps(top.discountBps)} di level ${top.name}.`
        : "Program level pembeli sedang dijeda. Total belanjamu tetap dihitung."}
    </p>
  );
}

/** Status level pembeli yang login; tamu melihat ajakan daftar. */
async function YourLevel() {
  await connection();
  const user = await getCurrentUser().catch(() => null);
  if (user && !isStaff(user.role)) {
    const loyalty = await getUserLoyalty(user.id);
    const first = user.name?.trim().split(/\s+/)[0] || user.email.split("@")[0]!;
    return (
      <section
        aria-label="Levelmu sekarang"
        className="grid grid-cols-1 items-center gap-6 rounded-3xl bg-hijau-kedai p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
      >
        <div className="flex flex-col gap-3 text-putih">
          <h2 className="text-h2">Levelmu sekarang</h2>
          <p className="text-body text-putih/80">
            {loyalty.next
              ? `Belanja ${formatRupiah(loyalty.toNext)} lagi untuk naik ke ${loyalty.next.name} dan dapat diskon ${formatPercentBps(loyalty.next.discountBps)}.`
              : "Kamu sudah di level tertinggi. Terima kasih sudah jadi langganan."}
          </p>
          <Button asChild variant="accent" size="lg" className="w-fit">
            <Link href="/produk">Belanja sekarang</Link>
          </Button>
        </div>
        <MemberCard
          className="lg:-rotate-1"
          holder={first}
          spent={loyalty.spent.toString()}
          level={loyalty.current.level}
          levels={toLevelDto(loyalty.levels)}
          progress={loyalty.progress}
          enabled={loyalty.enabled}
        />
      </section>
    );
  }
  if (user) return null;
  return (
    <section
      aria-label="Mulai kumpulkan level"
      className="flex flex-col items-start gap-4 rounded-3xl bg-hijau-kedai p-6 text-putih sm:flex-row sm:items-center sm:justify-between sm:p-8"
    >
      <div>
        <h2 className="text-h2">Mulai dari level 0, gratis</h2>
        <p className="text-body text-putih/80">
          Daftar, belanja, dan diskonmu naik sendiri. Tanpa biaya keanggotaan.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button asChild variant="accent" size="lg">
          <Link href="/register">Daftar gratis</Link>
        </Button>
        <Link href="/login?callbackUrl=/level" className="text-label underline-offset-4 hover:underline">
          Sudah punya akun? Masuk
        </Link>
      </div>
    </section>
  );
}

async function Ladder() {
  await connection();
  const [config, { popular }] = await Promise.all([getPublicLoyaltyConfig(), getHomeSections()]);
  if (!config.levels.length) return null;
  const example = popular[0];
  return (
    <div className="rounded-3xl bg-card p-5 shadow-kartu sm:p-8">
      <LevelLadder
        levels={toLevelDto(config.levels)}
        example={
          example ? { name: presentName(example.name).title, price: example.sellingPrice.toString() } : null
        }
      />
      <table className="mt-8 w-full text-left text-body">
        <caption className="sr-only">Daftar level pembeli</caption>
        <thead className="text-caption text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-3 font-medium">
              Level
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Total belanja mulai
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Diskon semua produk
            </th>
          </tr>
        </thead>
        <tbody>
          {config.levels.map((l) => (
            <tr key={l.level} className="border-b border-border last:border-0">
              <th scope="row" className="py-3 pr-3 text-label">
                {l.level}. {l.name}
              </th>
              <td className="py-3 pr-3 tabular-nums">{formatRupiah(l.minSpent)}</td>
              <td className="py-3 text-right text-label tabular-nums text-hijau-kedai">
                {formatPercentBps(l.discountBps)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

import { ShieldAlert } from "lucide-react";
import { TrackEvent } from "@/components/analytics/track-event";
import { getWalletBalance } from "@/server/wallet/queries";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { Breadcrumbs, Storefront } from "@/components/catalog/storefront";
import { ProductLogo } from "@/components/catalog/product-logo";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/server/auth/session";
import { presentName } from "@/server/catalog/present";
import { formatRupiah } from "@/shared/format";
import { getMaintenance } from "@/server/ops/settings";
import { getCheckoutQuote, priceForUser } from "@/server/orders/checkout";
import { formatPercentBps } from "@/shared/loyalty";
import { getPaymentConfig } from "@/server/wallet/config";
import { PaymentChoice } from "@/components/orders/payment-choice";
import { qrisAllowedFor } from "@/server/orders/direct-qris";
import { getPaymentAdapter } from "@/server/payment/registry";
import { confirmCheckoutAction } from "./actions";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };
// Aksi konfirmasi menunggu supplier beberapa detik.
export const maxDuration = 30;

const ERRORS: Record<string, string> = {
  insufficient_balance: "Saldo kamu tidak cukup. Isi saldo dulu, lalu ulangi pembelian.",
  out_of_stock: "Stok di penyedia tidak cukup untuk jumlah ini. Coba jumlah lebih kecil atau produk lain.",
  price_changed: "Harga produk baru saja berubah. Periksa harga terbaru di bawah lalu konfirmasi lagi.",
  invalid_quantity: "Jumlah di luar batas pembelian produk ini.",
  unavailable: "Produk ini sedang tidak bisa dibeli.",
  frozen: "Akun kamu sedang ditinjau sehingga pembelian ditahan. Hubungi CS.",
  maintenance: "Pembelian sedang ditutup sementara untuk pemeliharaan. Coba lagi sebentar lagi.",
  setuju: "Centang pernyataan tanpa garansi untuk melanjutkan.",
  "tidak-valid": "Data checkout tidak valid. Muat ulang halaman lalu coba lagi.",
  qris_amount: "Total pesanan di luar batas pembayaran QRIS. Pakai saldo atau ubah jumlah.",
  qris_failed: "Kode QRIS gagal dibuat. Coba lagi sebentar lagi atau bayar dengan saldo.",
  "terlalu-sering": "Terlalu banyak pembelian dalam satu jam. Coba lagi nanti atau hubungi CS.",
};

export default function CheckoutPage({ params, searchParams }: PageProps<"/checkout/[slug]">) {
  return (
    <Storefront>
      <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
        <Suspense fallback={<PageSkeleton />}>
          <Checkout params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </Storefront>
  );
}

async function Checkout({ params, searchParams }: PageProps<"/checkout/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const user = await requireUser(`/checkout/${slug}?jumlah=${encodeURIComponent(one(sp.jumlah) ?? "1")}`);

  const quote = await getCheckoutQuote(slug);
  if (quote === "not_found") notFound();
  if (typeof quote === "string") {
    return (
      <>
        <h1 className="text-h1">Checkout</h1>
        <Alert variant="warning">
          {quote === "price_review"
            ? "Harga produk ini sedang diperbarui. Coba lagi beberapa saat lagi."
            : "Produk ini sedang tidak bisa dibeli."}
        </Alert>
        <Button asChild variant="outline" className="w-fit">
          <Link href={`/produk/${slug}`}>Kembali ke produk</Link>
        </Button>
      </>
    );
  }

  const requested = Number.parseInt(one(sp.jumlah) ?? "", 10);
  const quantity = Number.isFinite(requested)
    ? Math.min(quote.maxQty, Math.max(quote.minQty, requested))
    : quote.minQty;
  const [wallet, payment, maintenance, price] = await Promise.all([
    getWalletBalance(user.id),
    getPaymentConfig(),
    getMaintenance(),
    priceForUser(quote, user.id),
  ]);
  const subtotal = quote.unitPrice * BigInt(quantity);
  const total = price.unitPrice * BigInt(quantity);
  const discount = subtotal - total;
  const balance = wallet?.balance ?? 0n;
  const short = total > balance ? total - balance : 0n;
  const topUp = short > 0n ? (short > payment.minDeposit ? roundUp(short, 1_000n) : payment.minDeposit) : 0n;
  const qrisOk = Boolean(getPaymentAdapter()) && qrisAllowedFor(total, payment);
  const galat = one(sp.galat);
  const { title } = presentName(quote.name);

  return (
    <>
      <Breadcrumbs items={[{ href: `/produk/${quote.slug}`, label: title }, { label: "Checkout" }]} />
      <TrackEvent
        name="begin_checkout"
        params={{
          currency: "IDR",
          value: Number(total),
          items: [{ item_id: quote.slug, item_name: title, price: Number(price.unitPrice), quantity }],
        }}
      />
      <h1 className="text-h1">Checkout</h1>
      {galat && ERRORS[galat] ? <Alert variant="warning">{ERRORS[galat]}</Alert> : null}

      <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <ProductLogo category={quote.categoryName} name={quote.name} size="md" />
          <div className="min-w-0">
            <p className="text-label">{title}</p>
            <p className="text-caption text-muted-foreground">
              {discount > 0n ? (
                <>
                  <s>{formatRupiah(quote.unitPrice)}</s>{" "}
                  <span className="font-semibold text-foreground">{formatRupiah(price.unitPrice)}</span> per item
                </>
              ) : (
                <>{formatRupiah(quote.unitPrice)} per item</>
              )}
            </p>
          </div>
        </div>

        {quote.maxQty > quote.minQty ? (
          <form className="flex items-end gap-2" action={`/checkout/${quote.slug}`}>
            <div className="flex flex-col gap-1">
              <label htmlFor="jumlah" className="text-caption text-muted-foreground">
                Jumlah ({quote.minQty}–{quote.maxQty})
              </label>
              <Input
                id="jumlah"
                name="jumlah"
                type="number"
                inputMode="numeric"
                min={quote.minQty}
                max={quote.maxQty}
                defaultValue={quantity}
                className="w-28"
              />
            </div>
            <Button type="submit" variant="outline">
              Ubah
            </Button>
          </form>
        ) : null}

        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t border-border pt-4 text-body">
          <dt className="text-muted-foreground">
            {quantity} × {formatRupiah(quote.unitPrice)}
          </dt>
          <dd className="text-right tabular-nums">{formatRupiah(subtotal)}</dd>
          {discount > 0n ? (
            <>
              <dt className="text-success">
                Potongan Level {price.level} {price.levelName} ({formatPercentBps(price.discountBps)})
              </dt>
              <dd className="text-right tabular-nums text-success" data-testid="checkout-discount">
                −{formatRupiah(discount)}
              </dd>
            </>
          ) : null}
          <dt className="text-label">Total bayar</dt>
          <dd className="text-right text-label tabular-nums" data-testid="checkout-total">
            {formatRupiah(total)}
          </dd>
        </dl>
      </section>

      {maintenance.enabled ? (
        <Alert variant="warning">{maintenance.message}</Alert>
      ) : (
        <form action={confirmCheckoutAction} className="flex flex-col gap-4">
          <PaymentChoice
            total={formatRupiah(total)}
            defaultMethod={short === 0n || !qrisOk ? "saldo" : "qris"}
            saldo={{
              ok: short === 0n,
              balance: formatRupiah(balance),
              after: short === 0n ? formatRupiah(balance - total) : null,
              short: short > 0n ? formatRupiah(short) : null,
              topUpHref: `/dashboard/deposit?nominal=${topUp}`,
            }}
            qris={{
              ok: qrisOk,
              note: !payment.qrisEnabled
                ? "QRIS sedang tidak tersedia."
                : total < payment.minDeposit
                  ? `Minimal ${formatRupiah(payment.minDeposit)} untuk bayar langsung dengan QRIS. Pakai saldo atau tambah jumlah.`
                  : `Maksimal ${formatRupiah(payment.maxDeposit)} per pembayaran QRIS.`,
            }}
          >
            <input type="hidden" name="slug" value={quote.slug} />
            <input type="hidden" name="quantity" value={quantity} />
            <input type="hidden" name="unitPrice" value={quote.unitPrice.toString()} />
            <input type="hidden" name="paidUnitPrice" value={price.unitPrice.toString()} />
            <input type="hidden" name="idempotencyKey" value={randomUUID()} />
            <label className="flex items-start gap-3 text-body">
              <input type="checkbox" name="ack" required className="mt-1 size-4 shrink-0" />
              <span>
                <ShieldAlert aria-hidden="true" className="mr-1 inline size-4 text-warning" />
                Saya paham produk ini dijual <strong>tanpa garansi</strong> dan akan memeriksa data segera
                setelah diterima. Pesanan yang gagal diproses dikembalikan ke saldo.
              </span>
            </label>
          </PaymentChoice>
          <p className="text-caption text-muted-foreground">
            Dengan membayar, kamu menyetujui{" "}
            <Link href="/syarat-ketentuan" className="underline">
              Syarat & Ketentuan
            </Link>{" "}
            dan{" "}
            <Link href="/kebijakan-refund" className="underline">
              Kebijakan Refund
            </Link>
            .
          </p>
        </form>
      )}
    </>
  );
}

function roundUp(n: bigint, step: bigint): bigint {
  return ((n + step - 1n) / step) * step;
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/account/app-shell";
import { PrintButton } from "@/components/orders/print-button";
import { requireUser } from "@/server/auth/session";
import { BRAND } from "@/server/brand";
import { getBusiness } from "@/server/legal/business";
import { presentName } from "@/server/catalog/present";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { getUserOrder } from "@/server/orders/queries";
import { ORDER_STATUS_LABEL } from "@/server/orders/rules";

export const metadata: Metadata = { title: "Invoice", robots: { index: false } };

export default function InvoicePage({ params }: PageProps<"/dashboard/pesanan/[orderNumber]/invoice">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Invoice params={params} />
    </Suspense>
  );
}

async function Invoice({ params }: Pick<PageProps<"/dashboard/pesanan/[orderNumber]/invoice">, "params">) {
  const user = await requireUser("/dashboard/pesanan");
  const { orderNumber } = await params;
  if (!/^KD-\d{6}-[A-Z2-9]{6}$/.test(orderNumber)) notFound();
  const order = await getUserOrder(user.id, orderNumber);
  if (!order?.invoice) notFound();
  const inv = order.invoice;
  const biz = await getBusiness();
  const refunds = order.items.flatMap((i) => i.refunds);
  const refundTotal = refunds.reduce((s, r) => s + r.amount, 0n);

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/dashboard/pesanan/${order.orderNumber}`}
          className="text-caption text-muted-foreground hover:underline"
        >
          ← Detail pesanan
        </Link>
        <PrintButton />
      </div>
      <article className="flex flex-col gap-6 rounded-lg border border-border bg-card p-6 print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-h2 text-primary">{BRAND.name}</p>
            <p className="text-caption text-muted-foreground">{BRAND.tagline}</p>
            {biz.legalName ? (
              <p className="mt-2 text-caption text-muted-foreground">
                {biz.legalName}
                {biz.nib ? ` · NIB ${biz.nib}` : ""}
                {biz.address ? (
                  <>
                    <br />
                    {biz.address}
                  </>
                ) : null}
                {biz.email ? (
                  <>
                    <br />
                    {biz.email}
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <h1 className="text-h3">Invoice</h1>
            <p className="font-mono text-label">{inv.invoiceNumber}</p>
            <p className="text-caption text-muted-foreground">Tanggal {formatDateTimeWib(inv.issuedAt)}</p>
          </div>
        </header>

        <dl className="grid gap-1 text-body sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Ditagihkan kepada</dt>
          <dd>
            {user.name ? `${user.name} · ` : ""}
            {user.email}
          </dd>
          <dt className="text-muted-foreground">Nomor pesanan</dt>
          <dd className="font-mono">{order.orderNumber}</dd>
          <dt className="text-muted-foreground">Metode bayar</dt>
          <dd>Saldo Kedai Digi</dd>
          <dt className="text-muted-foreground">Status pesanan</dt>
          <dd>{ORDER_STATUS_LABEL[order.status].label}</dd>
        </dl>

        <table className="w-full text-left text-body">
          <thead className="border-b border-border text-caption text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">Produk</th>
              <th className="py-2 text-right font-medium">Jumlah</th>
              <th className="py-2 text-right font-medium">Harga</th>
              <th className="py-2 text-right font-medium">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {order.items.map((i) => (
              <tr key={i.id}>
                <td className="py-2 pr-2">{presentName(i.productName).title}</td>
                <td className="py-2 text-right tabular-nums">{i.quantity}</td>
                <td className="py-2 text-right tabular-nums">{formatRupiah(i.listUnitPrice ?? i.unitPrice)}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatRupiah((i.listUnitPrice ?? i.unitPrice) * BigInt(i.quantity))}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-border">
            <tr>
              <td colSpan={3} className="py-2 text-right text-muted-foreground">
                Subtotal
              </td>
              <td className="py-2 text-right tabular-nums">{formatRupiah(inv.subtotal)}</td>
            </tr>
            {inv.discountAmount > 0n ? (
              <tr>
                <td colSpan={3} className="py-1 text-right text-muted-foreground">
                  Potongan Level {order.loyaltyLevel}
                </td>
                <td className="py-1 text-right tabular-nums">−{formatRupiah(inv.discountAmount)}</td>
              </tr>
            ) : null}
            {inv.taxAmount > 0n ? (
              <tr>
                <td colSpan={3} className="py-1 text-right text-muted-foreground">
                  Pajak
                </td>
                <td className="py-1 text-right tabular-nums">{formatRupiah(inv.taxAmount)}</td>
              </tr>
            ) : null}
            <tr>
              <td colSpan={3} className="py-2 text-right text-label">
                Total
              </td>
              <td className="py-2 text-right text-label tabular-nums">{formatRupiah(inv.total)}</td>
            </tr>
            {refundTotal > 0n ? (
              <tr>
                <td colSpan={3} className="py-1 text-right text-muted-foreground">
                  Dikembalikan ke saldo
                </td>
                <td className="py-1 text-right tabular-nums">−{formatRupiah(refundTotal)}</td>
              </tr>
            ) : null}
          </tfoot>
        </table>

        <footer className="border-t border-border pt-4 text-caption text-muted-foreground">
          Produk digital dijual tanpa garansi. Pesanan yang gagal diproses dikembalikan ke saldo Kedai Digi.
          Dokumen ini dibuat otomatis dan sah tanpa tanda tangan.
        </footer>
      </article>
    </div>
  );
}

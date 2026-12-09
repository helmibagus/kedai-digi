import { Clock, Download, QrCode } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { AutoRefresh, Countdown } from "@/components/wallet/deposit-live";
import { simulatePaymentAction } from "@/app/dashboard/deposit/[id]/dev-actions";
import { formatDateTimeWib, formatRupiah } from "@/shared/format";
import { EXPIRY_GRACE_MS } from "@/server/payment/deposits";

/**
 * Panel bayar QRIS (deposit maupun pesanan QRIS langsung): nominal tepat, kode QR, hitung
 * mundur, simpan QR, batalkan. Halaman dimuat ulang otomatis sampai pembayaran terkonfirmasi.
 */
export async function QrisPayment(props: {
  depositId: string;
  qrString: string;
  total: bigint;
  base: bigint;
  uniqueCode: bigint;
  expiresAt: Date;
  /** Kalimat tentang ke mana kode unik pergi. */
  uniqueNote: string;
  /** Tombol batal (form) dan ke mana kembali setelah simulasi di mode development. */
  cancel: { action: (formData: FormData) => Promise<void>; fields: Record<string, string>; label: string };
  backPath: string;
  isDev: boolean;
  /** Langkah terakhir di "Cara bayar". */
  afterPay: string;
}) {
  const [svg, png] = await Promise.all([
    QRCode.toString(props.qrString, { type: "svg", margin: 2, errorCorrectionLevel: "M" }),
    QRCode.toDataURL(props.qrString, { margin: 4, width: 720, errorCorrectionLevel: "M" }),
  ]);
  return (
    <>
      <AutoRefresh untilIso={new Date(props.expiresAt.getTime() + EXPIRY_GRACE_MS).toISOString()} />
      <section className="grid gap-6 rounded-xl border border-border bg-card p-5 sm:grid-cols-[minmax(0,15rem)_1fr] sm:items-center sm:p-6">
        <div className="mx-auto w-full max-w-60 rounded-lg border-4 border-hijau-kedai bg-white p-2">
          <div
            role="img"
            aria-label={`Kode QRIS untuk membayar ${formatRupiah(props.total)}`}
            className="[&>svg]:h-auto [&>svg]:w-full"
            // SVG dibuat server dari string QRIS gateway oleh pustaka qrcode, bukan input pengguna.
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-caption text-muted-foreground">Bayar tepat</p>
            <p className="text-display tabular-nums" data-testid="amount-to-pay">
              {formatRupiah(props.total)}
            </p>
            {props.uniqueCode > 0n ? (
              <p className="text-caption text-muted-foreground">
                {formatRupiah(props.base)} ditambah kode unik {formatRupiah(props.uniqueCode)}.{" "}
                {props.uniqueNote}
              </p>
            ) : null}
          </div>
          <div>
            <p className="flex items-center gap-2 whitespace-nowrap text-label">
              <Clock aria-hidden="true" className="size-4 text-primary" /> Sisa waktu{" "}
              <Countdown expiresAt={props.expiresAt.toISOString()} />
            </p>
            <p className="text-caption text-muted-foreground">
              Berlaku sampai {formatDateTimeWib(props.expiresAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href={png} download={`qris-kedai-digi-${props.total}.png`}>
                <Download aria-hidden="true" /> Simpan QR
              </a>
            </Button>
            <form action={props.cancel.action}>
              {Object.entries(props.cancel.fields).map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
              <Button type="submit" variant="ghost">
                {props.cancel.label}
              </Button>
            </form>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-h3">Cara bayar</h2>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body">
          <li>Buka aplikasi bank atau e-wallet (GoPay, OVO, DANA, ShopeePay, m-banking, dan lainnya).</li>
          <li>
            Pilih <strong>Scan/Bayar QRIS</strong>, lalu pindai kode di atas. Kalau membuka dari HP ini, pakai{" "}
            <strong>Simpan QR</strong> lalu unggah gambarnya dari galeri.
          </li>
          <li>
            Pastikan nominal <strong className="tabular-nums">{formatRupiah(props.total)}</strong> tepat
            sampai digit terakhir, lalu bayar.
          </li>
          <li>{props.afterPay}</li>
        </ol>
      </section>

      {props.isDev ? (
        <form
          action={simulatePaymentAction}
          className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-border p-3"
        >
          <input type="hidden" name="id" value={props.depositId} />
          <input type="hidden" name="back" value={props.backPath} />
          <span className="text-caption text-muted-foreground">Mode development (gateway tiruan):</span>
          <Button type="submit" name="event" value="paid" variant="secondary" size="sm">
            <QrCode aria-hidden="true" /> Simulasikan pembayaran
          </Button>
          <Button type="submit" name="event" value="expired" variant="ghost" size="sm">
            Simulasikan kedaluwarsa
          </Button>
        </form>
      ) : null}
    </>
  );
}

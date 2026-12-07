import { ShieldAlert } from "lucide-react";
import Link from "next/link";

/**
 * Klausul "tanpa garansi" (kebijakan toko). Dipasang di halaman legal yang masih draf
 * agar sudah berlaku sebelum dokumen lengkap terbit; teks final ikut dokumen legal.
 */
export const NO_WARRANTY_CLAUSE =
  "Semua produk di Kedai Digi dijual tanpa garansi, termasuk bila penyedia atau keterangan produk menyebut adanya garansi, penggantian, atau refund. Periksa data segera setelah kamu terima.";

export const FAILED_ORDER_CLAUSE =
  "Bila pesanan gagal diproses atau data tidak terkirim, dana pesanan dikembalikan ke saldo Kedai Digi kamu.";

export function NoWarrantyNotice() {
  return (
    <section
      aria-labelledby="tanpa-garansi"
      className="flex gap-3 rounded-lg border border-amber-300/60 bg-amber-50 p-4 text-body dark:border-amber-500/40 dark:bg-amber-950/30"
    >
      <ShieldAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="flex flex-col gap-1">
        <h2 id="tanpa-garansi" className="font-semibold">
          Produk tanpa garansi
        </h2>
        <p>{NO_WARRANTY_CLAUSE}</p>
        <p>
          {FAILED_ORDER_CLAUSE} Detailnya akan dimuat di{" "}
          <Link href="/kebijakan-refund" className="underline">
            Kebijakan Refund
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

import Link from "next/link";
import { NO_WARRANTY_CLAUSE } from "@/components/legal/no-warranty-notice";
import { ContactLines } from "@/components/legal/legal-page";
import type { Business } from "@/server/legal/business-rules";

const RULES: Array<[string, string]> = [
  [
    "Penyedia menolak pesanan atau pesanan gagal",
    "Refund penuh ke saldo, otomatis saat status gagal kami terima.",
  ],
  [
    "Pesanan hanya terkirim sebagian",
    "Refund ke saldo sebanding dengan jumlah yang tidak terkirim, otomatis saat status akhir kami terima.",
  ],
  [
    "Status pesanan belum pasti",
    "Belum ada refund. Kami cek langsung ke penyedia, lalu mengirim datanya atau mengembalikan dana penuh ke saldo.",
  ],
  [
    "Data sudah terkirim dan sesuai pesanan",
    "Tidak dapat direfund, termasuk bila produk bermasalah di kemudian hari.",
  ],
  [
    "Kesalahan data yang kamu isi saat membeli",
    "Tidak dapat direfund bila pesanan sudah diproses sesuai isian.",
  ],
  ["Saldo yang belum terpakai", "Tidak dapat dicairkan."],
];

export function RefundDoc({ b }: { b: Business }) {
  return (
    <>
      <h2>Prinsip utama</h2>
      <ul>
        <li>
          <strong>Semua refund dikembalikan ke saldo Kedai Digi</strong>, bukan ke rekening bank atau QRIS
          asal. Saldo tidak dapat dicairkan.
        </li>
        <li>Satu item pesanan hanya dapat direfund paling besar senilai item tersebut.</li>
        <li>{NO_WARRANTY_CLAUSE}</li>
      </ul>

      <h2>Kapan dana dikembalikan</h2>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Kondisi</th>
              <th>Hasil</th>
            </tr>
          </thead>
          <tbody>
            {RULES.map(([k, v]) => (
              <tr key={k}>
                <td>{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Data yang tidak sesuai pesanan</h2>
      <p>
        Bila data yang kamu terima kosong atau jelas berbeda dari produk yang kamu beli, laporkan segera lewat
        tiket sebelum data dipakai. Sertakan nomor pesanan dan tangkapan layar. Kami teruskan ke penyedia;
        bila penyedia mengganti atau mengembalikan dana, penggantian atau dana tersebut kami teruskan ke kamu.
      </p>

      <h2>Masalah isi saldo</h2>
      <p>
        Bila kamu sudah membayar tetapi saldo belum masuk, atau nominal yang kamu bayar berbeda, buat tiket
        kategori Deposit/Pembayaran dengan bukti bayar. Kami cocokkan dengan mutasi pembayaran lalu mengkredit
        saldo yang sesuai.
      </p>

      <h2>Cara mengajukan</h2>
      <ol>
        <li>
          Masuk, lalu buka <Link href="/dashboard/bantuan/baru">Bantuan → Buat tiket</Link> dan pilih pesanan
          terkait.
        </li>
        <li>Jelaskan masalahnya dan lampirkan bukti. Jangan menulis password akun di tiket.</li>
        <li>
          Tim kami membalas di tiket. Refund yang disetujui langsung masuk ke saldo dan tampil di mutasi
          saldo.
        </li>
      </ol>

      <h2>Kontak</h2>
      <ContactLines b={b} />
    </>
  );
}

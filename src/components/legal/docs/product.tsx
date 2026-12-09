import { NO_WARRANTY_CLAUSE } from "@/components/legal/no-warranty-notice";

export function ProductDoc() {
  return (
    <>
      <h2>Produk yang kami jual</h2>
      <p>
        Kedai Digi menjual produk digital yang dikirim otomatis oleh penyedia, seperti akun email, akun atau
        langganan aplikasi, dan kode digital. Setiap produk ditinjau tim kami sebelum tampil di katalog.
      </p>
      <ul>
        <li>Harga dalam Rupiah dan sudah final.</li>
        <li>
          Stok mengikuti stok penyedia dan dapat habis kapan saja. Halaman produk yang stoknya habis tetap
          tampil.
        </li>
        <li>
          Deskripsi produk kami rapikan dari keterangan penyedia; detail teknis dapat berubah mengikuti
          penyedia.
        </li>
        <li>{NO_WARRANTY_CLAUSE}</li>
      </ul>

      <h2>Produk yang tidak kami jual</h2>
      <ul>
        <li>Akun, data, atau akses yang diperoleh secara tidak sah, termasuk akun hasil peretasan.</li>
        <li>Data pribadi orang lain, termasuk daftar kontak atau basis data pelanggan.</li>
        <li>Akun bank, dompet digital, atau bursa kripto yang sudah terverifikasi atas nama orang lain.</li>
        <li>Perangkat lunak bajakan atau lisensi dari sumber yang tidak sah.</li>
        <li>Produk untuk judi, konten dewasa, penipuan, atau pengiriman spam.</li>
        <li>Dokumen atau identitas resmi, termasuk yang palsu.</li>
      </ul>
      <p>
        Produk yang melanggar kebijakan ini kami turunkan dari katalog. Bila kamu menemukan produk seperti
        itu, laporkan lewat halaman Kontak.
      </p>

      <h2>Merek dan platform pihak ketiga</h2>
      <p>
        Nama dan merek yang disebut di katalog milik pemiliknya masing-masing. Kedai Digi tidak berafiliasi
        dengan dan tidak didukung oleh merek atau platform tersebut. Pemakaian produk harus mengikuti aturan
        platform terkait.
      </p>
    </>
  );
}

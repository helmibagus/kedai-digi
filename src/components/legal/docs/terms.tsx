import Link from "next/link";
import { FAILED_ORDER_CLAUSE, NO_WARRANTY_CLAUSE } from "@/components/legal/no-warranty-notice";
import { ContactLines, V } from "@/components/legal/legal-page";
import type { Business } from "@/server/legal/business-rules";

export function TermsDoc({ b }: { b: Business }) {
  return (
    <>
      <h2>1. Tentang ketentuan ini</h2>
      <p>
        Kedai Digi dikelola oleh <V v={b.legalName} label="Nama badan usaha" /> (NIB{" "}
        <V v={b.nib} label="NIB" />
        ), selanjutnya disebut &quot;kami&quot;. Dengan membuat akun atau membeli di Kedai Digi, kamu
        menyetujui Syarat &amp; Ketentuan ini, <Link href="/kebijakan-refund">Kebijakan Refund</Link>,{" "}
        <Link href="/kebijakan-produk">Kebijakan Produk</Link>, dan{" "}
        <Link href="/kebijakan-privasi">Kebijakan Privasi</Link>.
      </p>
      <p>
        Bila ketentuan berubah, versi baru dan tanggal berlakunya kami tampilkan di halaman ini. Perubahan
        penting kami umumkan di situs sebelum berlaku.
      </p>

      <h2>2. Akun</h2>
      <ul>
        <li>Kamu harus cakap hukum, atau memakai Kedai Digi dengan persetujuan orang tua atau wali.</li>
        <li>Gunakan email aktif milikmu sendiri. Akun baru bisa dipakai setelah email diverifikasi.</li>
        <li>
          Jaga kerahasiaan password dan kode 2FA. Semua aktivitas dari akunmu menjadi tanggung jawabmu. Bila
          kamu menduga akunmu dipakai orang lain, segera ganti password dan hubungi kami.
        </li>
        <li>Satu akun untuk satu orang. Akun tidak boleh dijual atau dipindahtangankan.</li>
      </ul>

      <h2>3. Saldo Kedai Digi</h2>
      <ul>
        <li>
          Saldo adalah saldo internal untuk membeli produk di Kedai Digi. Saldo bukan rekening bank, bukan
          uang elektronik, tidak berbunga, dan tidak dapat ditransfer ke pengguna lain.
        </li>
        <li>
          <strong>Saldo tidak dapat dicairkan</strong> ke rekening bank atau dompet digital, termasuk saldo
          dari refund. Pengembalian dana diatur dalam <Link href="/kebijakan-refund">Kebijakan Refund</Link>.
        </li>
        <li>
          Saldo diisi lewat QRIS. Bayar tepat sesuai nominal yang tampil, termasuk kode unik di digit
          terakhir. Kode unik ikut masuk ke saldo. Batas minimum, maksimum, dan batas harian tampil di halaman
          isi saldo.
        </li>
        <li>
          Pembayaran dengan nominal berbeda, terlambat, atau tidak terdeteksi otomatis akan kami periksa
          manual. Simpan bukti bayar dan kirim lewat tiket bila saldo belum masuk.
        </li>
        <li>
          Kami dapat membekukan saldo sementara bila ada dugaan penipuan, pembayaran tidak sah, atau kesalahan
          sistem, selama pemeriksaan berlangsung.
        </li>
      </ul>

      <h2>4. Pembelian</h2>
      <ul>
        <li>Harga dalam Rupiah dan sudah final. Tidak ada biaya tambahan saat checkout.</li>
        <li>
          Harga dan stok dapat berubah sewaktu-waktu. Harga yang berlaku adalah harga saat kamu menekan tombol
          bayar.
        </li>
        <li>
          Pesanan diteruskan otomatis ke penyedia. Data produk (mis. email dan password akun) tampil
          terenkripsi di halaman pesanan setelah dikirim penyedia.
        </li>
        <li>
          Periksa data segera setelah diterima dan ganti password bila produk mengizinkan. Data pesanan
          dihapus otomatis setelah <V v={b.deliveryRetentionDays} label="Masa simpan data pesanan" /> hari,
          jadi simpan sendiri bila masih dibutuhkan.
        </li>
        <li>Kamu bertanggung jawab atas kebenaran data yang kamu isi saat membeli.</li>
      </ul>

      <h2>5. Produk tanpa garansi</h2>
      <p>{NO_WARRANTY_CLAUSE}</p>
      <p>{FAILED_ORDER_CLAUSE}</p>
      <p>
        Banyak produk adalah akun atau langganan di platform pihak ketiga. Kamu bertanggung jawab memakai
        produk sesuai aturan platform tersebut. Kedai Digi tidak berafiliasi dengan merek atau platform yang
        disebut di katalog; semua merek dagang milik pemiliknya masing-masing.
      </p>

      <h2>6. Yang tidak boleh dilakukan</h2>
      <ul>
        <li>Memakai Kedai Digi untuk kegiatan yang melanggar hukum, penipuan, atau spam.</li>
        <li>Membayar dengan dana yang bukan milikmu atau tanpa izin pemiliknya.</li>
        <li>Membuat banyak akun untuk menghindari batas transaksi atau kuota.</li>
        <li>Mengganggu, membebani, atau mencoba membobol sistem, termasuk memakai bot tanpa izin.</li>
      </ul>
      <p>
        Pelanggaran dapat membuat akun ditangguhkan atau ditutup. Saldo pada akun yang ditangguhkan dibekukan
        sampai pemeriksaan selesai.
      </p>

      <h2>7. Batas tanggung jawab</h2>
      <p>
        Sejauh diizinkan hukum, tanggung jawab kami atas satu pesanan paling besar senilai pesanan tersebut.
        Kami tidak bertanggung jawab atas tindakan platform pihak ketiga terhadap akun atau langganan yang
        kamu beli, seperti pemblokiran atau perubahan layanan oleh platform tersebut.
      </p>

      <h2>8. Hukum yang berlaku dan penyelesaian keluhan</h2>
      <p>
        Ketentuan ini tunduk pada hukum Republik Indonesia. Keluhan kami selesaikan lebih dulu secara
        musyawarah lewat tiket atau kontak di bawah. Bila tidak tercapai kesepakatan, kamu dapat menempuh
        jalur penyelesaian sengketa konsumen sesuai peraturan yang berlaku.
      </p>

      <h2>9. Kontak</h2>
      <ContactLines b={b} />
    </>
  );
}

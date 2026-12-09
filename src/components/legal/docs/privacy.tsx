import Link from "next/link";
import { ContactLines, V } from "@/components/legal/legal-page";
import type { Business } from "@/server/legal/business-rules";

const DATA: Array<[string, string, string]> = [
  [
    "Akun",
    "Nama, email, password (disimpan sebagai hash), status 2FA",
    "Membuat dan mengamankan akun, verifikasi email",
  ],
  [
    "Keamanan",
    "Alamat IP, jenis perangkat/browser, riwayat masuk dan sesi",
    "Mencegah penipuan dan akses tidak sah",
  ],
  [
    "Transaksi",
    "Isi saldo, pembelian, refund, nomor invoice",
    "Menjalankan pesanan dan kewajiban pencatatan keuangan",
  ],
  ["Data pesanan", "Data akun atau kode yang kamu beli (terenkripsi)", "Menyerahkan produk kepadamu"],
  ["Bantuan", "Isi tiket dan lampiran", "Menangani pertanyaan dan keluhan"],
  ["Analitik", "Halaman yang dikunjungi, hanya bila kamu mengizinkan cookie analitik", "Memperbaiki situs"],
];

const PROCESSORS: Array<[string, string]> = [
  ["Vercel", "Hosting aplikasi"],
  ["Supabase", "Database (server di Singapura)"],
  ["Penyedia pembayaran QRIS", "Memproses pembayaran isi saldo"],
  ["Resend", "Mengirim email transaksional"],
  ["Cloudflare Turnstile", "Mencegah bot saat daftar dan masuk"],
  ["Sentry", "Mencatat error aplikasi; data sensitif disaring"],
  ["Google Analytics", "Statistik kunjungan, hanya dengan persetujuanmu"],
];

export function PrivacyDoc({ b }: { b: Business }) {
  return (
    <>
      <p>
        Kebijakan ini menjelaskan data pribadi yang dikumpulkan <V v={b.legalName} label="Nama badan usaha" />{" "}
        sebagai pengendali data Kedai Digi, untuk apa data dipakai, dan hak kamu sesuai Undang-Undang Nomor 27
        Tahun 2022 tentang Pelindungan Data Pribadi.
      </p>

      <h2>Data yang kami kumpulkan</h2>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Jenis</th>
              <th>Contoh</th>
              <th>Tujuan</th>
            </tr>
          </thead>
          <tbody>
            {DATA.map(([a, c, d]) => (
              <tr key={a}>
                <td>{a}</td>
                <td>{c}</td>
                <td>{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Dasar pemrosesannya adalah pelaksanaan perjanjian saat kamu membuat akun dan membeli, kewajiban hukum
        (misalnya pencatatan keuangan dan pajak), serta persetujuanmu untuk cookie analitik.
      </p>

      <h2>Pihak yang memproses data untuk kami</h2>
      <ul>
        {PROCESSORS.map(([n, d]) => (
          <li key={n}>
            <strong>{n}</strong>: {d}.
          </li>
        ))}
      </ul>
      <p>
        Penyedia produk hanya menerima kode produk dan jumlah pesanan, tanpa nama atau email kamu. Kami tidak
        menjual data pribadi.
      </p>

      <h2>Keamanan</h2>
      <ul>
        <li>
          Data akun yang kamu beli dienkripsi AES-256 sebelum disimpan dan hanya bisa dibuka dari akunmu.
        </li>
        <li>
          Setiap kali data pesanan dibuka, waktunya dicatat. Staf hanya dapat membukanya dengan alasan
          tercatat.
        </li>
        <li>
          Password disimpan dalam bentuk hash. Kami tidak pernah meminta password lewat chat atau email.
        </li>
      </ul>

      <h2>Berapa lama data disimpan</h2>
      <ul>
        <li>
          Data akun atau kode yang kamu beli dihapus otomatis{" "}
          <strong>
            <V v={b.deliveryRetentionDays} label="Masa simpan data pesanan" /> hari
          </strong>{" "}
          setelah dikirim. Yang tersisa hanya catatan pesanannya.
        </li>
        <li>Catatan transaksi dan invoice disimpan selama diwajibkan peraturan perpajakan.</li>
        <li>Data akun disimpan selama akun aktif. Saat akun dihapus, data pribadi dianonimkan.</li>
      </ul>

      <h2>Cookie</h2>
      <p>
        Kami memakai cookie yang diperlukan agar kamu tetap masuk dan situs aman. Cookie analitik hanya aktif
        setelah kamu menekan &quot;Izinkan&quot; di banner cookie, dan dapat kamu ubah kapan saja lewat tautan
        pengaturan cookie di bagian bawah situs.
      </p>

      <h2>Hak kamu</h2>
      <ul>
        <li>
          Mengakses dan mengunduh salinan data pribadimu sendiri di{" "}
          <Link href="/dashboard/security">Akun → Keamanan akun</Link>.
        </li>
        <li>Memperbaiki data yang tidak akurat.</li>
        <li>Menarik persetujuan cookie analitik.</li>
        <li>
          Menghapus akun sendiri di halaman yang sama, setelah tidak ada pesanan, deposit, atau pengajuan
          refund yang masih berjalan. Identitasmu dihapus, data akun pesanan ikut dihapus, dan saldo yang
          tersisa hangus karena tidak dapat dicairkan (lihat{" "}
          <Link href="/syarat-ketentuan">Syarat &amp; Ketentuan</Link>).
        </li>
      </ul>
      <p>
        Permintaan lain, seperti koreksi data, ajukan lewat kontak di bawah. Kami dapat meminta verifikasi
        bahwa akun itu milikmu.
      </p>

      <h2>Bila terjadi kebocoran data</h2>
      <p>
        Bila terjadi kegagalan pelindungan data pribadi, kami memberi tahu pengguna yang terdampak dan pihak
        berwenang paling lambat 3 × 24 jam, sesuai UU Pelindungan Data Pribadi.
      </p>

      <h2>Kontak data pribadi</h2>
      <ContactLines b={b} />
    </>
  );
}

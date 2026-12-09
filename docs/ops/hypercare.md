# Soft launch & hypercare (PRD §25 Phase 9)

Soft launch berlangsung 14 hari dengan pelanggan undangan, batas deposit rendah, dan cek
harian. Peluncuran publik hanya dilakukan bila tidak ada selisih keuangan dan tidak ada
insiden kritis.

## 1. Sebelum hari pertama

Semua butir `[wajib]` di `pnpm ops:preflight` harus ✓. Lalu, sebagai SUPER_ADMIN:

1. **Admin → Pembayaran.** Turunkan batas deposit untuk masa soft launch:

   | Pengaturan                    | Normal      | Soft launch   |
   | ----------------------------- | ----------- | ------------- |
   | Minimum per transaksi         | Rp10.000    | Rp10.000      |
   | Maksimum per transaksi        | Rp1.000.000 | **Rp200.000** |
   | Batas harian per pelanggan    | Rp3.000.000 | **Rp500.000** |
   | Deposit terbuka per pelanggan | 3           | **2**         |

2. **Admin → Pengaturan → Soft launch.**
   - Pilih _Hanya dengan kode undangan_.
   - Isi kode undangan (6–40 karakter, mis. `KEDAI-BETA`). Kode hanya disimpan sebagai hash,
     jadi catat sendiri di tempat aman.
   - Kuota pelanggan: **100** (PRD menyarankan 50–100).
   - Centang _Mulai hypercare 14 hari dari hari ini_.
3. Kirim undangan berisi link `/register` dan kode. Halaman daftar menampilkan kolom
   _Kode undangan_ paling lambat satu menit setelah pengaturan disimpan.
4. **Admin → Pengaturan → Kirim alert uji.** Pastikan email (dan Telegram bila ada) masuk.
5. Lakukan satu transaksi uji sungguhan dengan akun sendiri: deposit Rp10.000, beli produk
   termurah, buka data pesanan. Cek rekonsiliasi di Admin → Wallet setelahnya.

## 2. Rutinitas harian (±15 menit, pagi setelah cron 03.00 WIB)

Buka **Admin → Hypercare**. Setiap baris berwarna kuning perlu ditindaklanjuti hari itu.

| Cek                     | Target                              | Bila tidak sesuai                                                               |
| ----------------------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| Rekonsiliasi wallet     | Selisih 0, dijalankan < 26 jam lalu | Runbook insiden §C. Jalankan ulang dari Admin → Wallet                          |
| Job gagal 24 jam        | 0                                   | Admin → Log → JobRun. Job gagal 2× berturut-turut sudah mengirim alert          |
| Pesanan UNKNOWN / macet | 0                                   | Cek dashboard HStockPlus, lalu _Hubungkan nomor pesanan_ atau _Gagal & refund_  |
| Deposit perlu review    | 0                                   | Cocokkan dengan mutasi QRIS di aplikasi merchant, lalu kredit manual atau tolak |
| Tiket terbuka           | Dibalas < 24 jam                    | Admin → Tiket                                                                   |
| Error supplier/gateway  | Mendekati 0                         | Lonjakan → runbook §A/§B                                                        |

Juga setiap hari:

- Saldo HStockPlus di Admin → Ringkasan cukup untuk penjualan 2–3 hari.
- HP Android merchant QRISGate menyala, online, dan aplikasinya tidak di-_force stop_.
- Catat ringkasan di log harian di bawah.

### Log harian

Salin tabel ini ke catatan internal (jangan simpan data pelanggan di repo):

| Hari | Tanggal | Pelanggan | Pesanan | Deposit | Rekonsiliasi | Insiden | Catatan |
| ---- | ------- | --------- | ------- | ------- | ------------ | ------- | ------- |
| 1    |         |           |         |         |              |         |         |

## 3. Evaluasi hari ke-14

Admin → Hypercare menampilkan _Belum siap_ beserta alasannya sampai syarat otomatis terpenuhi:

- sudah 14 hari berjalan,
- tidak ada hari dengan selisih rekonsiliasi,
- tidak ada pesanan UNKNOWN atau deposit review yang tersisa.

Syarat manual tambahan:

- Tidak ada insiden kritis (kebocoran data, saldo ganda, uang hilang) di catatan post-mortem.
- Tindak lanjut UAT, pentest, dan load test sudah ditutup atau diterima risikonya.
- Halaman legal sudah final.

Bila semua terpenuhi:

1. Admin → Pengaturan → Soft launch → _Terbuka untuk umum_.
2. Admin → Pembayaran → kembalikan batas deposit ke nilai normal (atau naikkan bertahap).
3. Pastikan `NEXT_PUBLIC_APP_ENV=production` agar mesin pencari boleh mengindeks.

Bila tidak, perpanjang soft launch 7 hari dan catat alasannya.

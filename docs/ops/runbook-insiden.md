# Runbook insiden (PRD §13)

Langkah pertama untuk semua insiden yang menyangkut uang: **nyalakan maintenance mode** di
Admin → Pengaturan. Deposit dan checkout langsung tertutup, katalog tetap tampil. Lebih baik
toko tutup 30 menit daripada saldo salah.

Setiap insiden dicatat dengan templat post-mortem di bagian akhir.

| Tingkat    | Contoh                                               | Respons                  |
| ---------- | ---------------------------------------------------- | ------------------------ |
| **Kritis** | Saldo ganda, uang hilang, kebocoran data, situs mati | Segera, maintenance mode |
| **Tinggi** | Gateway atau supplier mati, banyak pesanan UNKNOWN   | < 1 jam                  |
| **Sedang** | Satu job gagal, email tidak terkirim                 | Hari yang sama           |

## A. Payment gateway (QRISGate) mati

Tanda: deposit menumpuk di _menunggu bayar_, pelanggan lapor sudah bayar tetapi saldo tidak
masuk, alert webhook gagal verifikasi.

1. Cek HP Android merchant: menyala, online, aplikasi merchant dan QRISGate berjalan, notifikasi
   tidak diblokir.
2. Cek dashboard QRISGate apakah notifikasi terkirim.
3. Bila belum pulih dalam 15 menit: **Admin → Pembayaran → matikan deposit QRIS**. Checkout
   dengan saldo tetap berjalan.
4. Pembayaran yang masuk saat gangguan: cocokkan nominal unik di mutasi merchant dengan
   kode `DEP-…`, lalu **kredit manual** di Admin → Deposit (butuh re-auth). Jangan kredit dua
   kali; sistem menolak kode deposit yang sudah dibayar.
5. Webhook gagal verifikasi berulang tanpa gangguan nyata dapat berarti secret berubah atau ada
   upaya pemalsuan. Cek `QRISGATE_WEBHOOK_SECRET` di Vercel dan Admin → Log.

## B. Supplier (HStockPlus) mati atau saldo habis

Tanda: error `hstockplus` di Hypercare, pesanan UNKNOWN, alert saldo supplier rendah.

1. Saldo habis: isi saldo HStockPlus. Pesanan yang ditolak karena saldo sudah otomatis direfund
   ke saldo pelanggan.
2. API mati atau timeout: nyalakan maintenance mode bila lebih dari 3 pesanan menjadi UNKNOWN.
3. Untuk setiap pesanan UNKNOWN, cek dashboard HStockPlus:
   - pesanan ada → _Hubungkan nomor pesanan_;
   - pesanan tidak ada → _Gagal & refund_.
     **Jangan** mengirim ulang pesanan secara manual sebelum memastikan pesanan pertama tidak ada,
     karena supplier tidak punya kunci idempotensi.
4. Matikan maintenance mode setelah API normal dan antrean UNKNOWN kosong.

## C. Selisih rekonsiliasi / dugaan saldo ganda

Tanda: rekonsiliasi wallet `SELISIH`, alert selisih, pelanggan dengan saldo tidak wajar.

1. **Maintenance mode ON.**
2. Admin → Wallet: catat wallet yang selisih (saldo vs ledger) dari hasil rekonsiliasi.
3. Telusuri mutasi wallet tersebut: deposit, pembelian, refund, adjustment. Cari referensi
   ganda atau transaksi tanpa pasangan.
4. Koreksi hanya lewat **adjustment maker-checker** (FINANCE/ADMIN mengajukan, SUPER_ADMIN
   menyetujui) dengan alasan yang merujuk ke nomor insiden. Jangan mengubah tabel langsung di
   Supabase.
5. Jalankan rekonsiliasi lagi (`pnpm ops:reconcile` atau Admin → Wallet) sampai selisih 0.
6. Bila pelanggan sudah membelanjakan saldo berlebih, hubungi lewat tiket sebelum adjustment.
7. Maintenance mode OFF. Post-mortem wajib.

## D. Dugaan kebocoran data

Tanda: laporan pelanggan, `DeliveryAccessLog` tidak wajar, login admin mencurigakan.

1. **Maintenance mode ON.**
2. Cabut akses: reset password dan 2FA admin yang dicurigai; rotasi `AUTH_SECRET` (semua sesi
   keluar).
3. Bila kunci enkripsi diduga bocor: tambahkan versi kunci baru di `ENCRYPTION_KEYS` lalu deploy.
   Data baru memakai kunci baru; data lama tetap memakai kunci lama sampai dienkripsi ulang.
   Skrip enkripsi ulang massal belum ada (fungsi `reencrypt` sudah tersedia di
   `src/server/crypto/encryption.ts`), jadi minta pengembang membuatnya sebelum kunci lama dihapus.
4. Periksa `AuditLog` dan `DeliveryAccessLog` untuk menentukan data dan pelanggan yang terdampak.
5. UU PDP: pemberitahuan tertulis ke pelanggan terdampak dan lembaga terkait paling lambat
   **3 × 24 jam**. Libatkan konsultan hukum (lihat `docs/qa/kepatuhan.md`).
6. Post-mortem wajib.

## E. Domain / DNS / situs mati

1. Cek status Vercel dan Supabase.
2. Deployment terakhir bermasalah → Vercel → _Instant Rollback_ (lihat `docs/deploy/production.md`).
3. DNS: cek record di registrar dan Vercel → Domains. Perubahan DNS butuh waktu propagasi.
4. Database tidak bisa diakses: cek Supabase (project tidak di-_pause_, kuota). Bila data rusak,
   ikuti `docs/ops/restore-drill.md`.
5. Webhook QRISGate yang gagal saat situs mati: cocokkan manual seperti §A.4.

## Templat post-mortem

```
Nomor insiden : INC-YYYYMMDD-NN
Tingkat       : Kritis / Tinggi / Sedang
Mulai–selesai : (WIB)
Dampak        : jumlah pelanggan, pesanan, nominal
Kronologi     :
Penyebab      :
Tindakan      :
Pencegahan    : (tugas + penanggung jawab + tenggat)
```

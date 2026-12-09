# UAT: MVP Acceptance Criteria (PRD §26)

Kolom **Otomatis** menunjukkan test yang sudah menjaga kriteria itu di CI. UAT manual tetap dijalankan sekali di production dengan akun uji sebelum soft launch. Isi kolom **Hasil** dengan ✓/✗, tanggal, dan catatan.

Kode test: **U** unit (`src/**/*.test.ts`), **I** integration (`tests/integration`), **E** E2E (`tests/e2e`), **S** skenario PRD §27 (`tests/integration/prd-scenarios.test.ts`).

| #   | Kriteria                                           | Otomatis                       | Langkah UAT manual (production)                                  | Hasil |
| --- | -------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------- | ----- |
| 1   | Homepage berfungsi                                 | E `public`                     | Buka beranda di HP & desktop                                     |       |
| 2   | Katalog produk tersedia                            | E `public`, I catalog-sync     | `/produk`, cari "gmail", buka 3 produk                           |       |
| 3   | Sinkronisasi HStockPlus berfungsi                  | I catalog-sync                 | `/admin/katalog` → jalankan sinkronisasi, cek log job            |       |
| 4   | Login & registrasi                                 | E `purchase`                   | Daftar akun baru, verifikasi email, login                        |       |
| 5   | Wallet IDR tersedia                                | I wallet, E                    | `/dashboard/wallet` menampilkan Rp0 untuk akun baru              |       |
| 6   | QRIS menghasilkan pembayaran                       | I payment, E                   | Deposit Rp10.000 → QR tampil dengan kode unik                    |       |
| 7   | Webhook QRIS terverifikasi                         | I payment, S1, E `public`      | Bayar QR sungguhan → saldo masuk otomatis                        |       |
| 8   | Deposit otomatis tercatat                          | I payment                      | `/dashboard/deposit/history` & `/admin/deposits`                 |       |
| 9   | Saldo tidak bertambah dua kali                     | S1, I wallet                   | QRISGate dashboard → kirim ulang webhook → saldo tetap           |       |
| 10  | Checkout memakai wallet                            | S2, E                          | Beli produk termurah                                             |       |
| 11  | Order terkirim ke supplier                         | I orders, E                    | Pesanan muncul di dashboard HStockPlus                           |       |
| 12  | Status order tersinkronisasi                       | I orders                       | Status berubah ke Selesai, data bisa dibuka                      |       |
| 13  | Refund diproses aman                               | S4, I orders                   | Admin refund satu item → saldo kembali sekali                    |       |
| 14  | Admin mengatur harga                               | I catalog-sync                 | Ubah harga satu produk, cek halaman publik                       |       |
| 15  | Admin mengelola deposit                            | I payment                      | Kredit manual deposit kedaluwarsa (dengan re-auth)               |       |
| 16  | API key aman                                       | `ops:preflight`, review        | Key hanya di Vercel (Sensitive), tidak ada di repo/log           |       |
| 17  | SEO teknis                                         | E `public`                     | `robots.txt` Allow, sitemap, Rich Results Test 1 produk          |       |
| 18  | Mobile responsive                                  | E `mobile`                     | Checkout & deposit di HP sungguhan                               |       |
| 19  | Binance Pay & crypto nonaktif                      | `ops:preflight`                | Tidak ada opsi selain QRIS di halaman deposit                    |       |
| 20  | Data pengiriman terenkripsi & hanya pemilik        | S7, S9, E IDOR                 | Akun lain membuka URL pesanan → tidak ditemukan                  |       |
| 21  | 2FA untuk semua admin                              | `ops:preflight`, U permissions | Admin tanpa 2FA dipaksa setup                                    |       |
| 22  | Produk sinkronisasi tidak tampil sebelum disetujui | I catalog-sync                 | Produk DRAFT tidak ada di `/produk`                              |       |
| 23  | Email transaksional terkirim                       | —                              | Verifikasi, reset password, pesanan selesai, balasan tiket       |       |
| 24  | Background job berjalan & tercatat                 | I                              | `/admin/log` → Job: sync, reconcile, orders-sync                 |       |
| 25  | Status Payment/Deposit/Order konsisten (7.7)       | I payment, I orders            | Bandingkan 3 deposit & 3 pesanan di admin                        |       |
| 26  | Tiket support end-to-end                           | I ops-admin, E                 | Buat tiket → balas → tutup                                       |       |
| 27  | Permission matrix di server                        | U permissions, S8, E           | Login SUPPORT → `/admin/wallet` ditolak                          |       |
| 28  | Rate limit & Turnstile aktif                       | U turnstile, `ops:preflight`   | 6× login salah → terkunci; widget Turnstile muncul di registrasi |       |
| 29  | Halaman legal dipublikasikan                       | `ops:preflight`                | Semua halaman legal berisi teks final                            |       |
| 30  | Merek, logo, favicon                               | —                              | Cek DJKI; favicon & logo tampil                                  |       |

## Skenario wajib PRD §27

| #   | Skenario                               | Test            | Status                                                          |
| --- | -------------------------------------- | --------------- | --------------------------------------------------------------- |
| 1   | 10 webhook PAID paralel → satu kredit  | S1              | Otomatis                                                        |
| 2   | 2 checkout paralel, saldo cukup satu   | S2              | Otomatis                                                        |
| 3   | Supplier timeout → UNKNOWN tanpa retry | S3              | Otomatis                                                        |
| 4   | 2 refund paralel → satu refund         | S4              | Otomatis                                                        |
| 5   | PAID untuk EXPIRED → review            | S5              | Otomatis                                                        |
| 6   | Direct pay produk habis → refund       | S6 (`todo`)     | Direct pay belum dibangun; wajib diisi sebelum fitur dinyalakan |
| 7   | IDOR pesanan/tiket/data pengiriman     | S7, E           | Otomatis                                                        |
| 8   | SUPPORT tidak bisa adjustment via API  | S8, U           | Otomatis (dicek juga di lapisan library)                        |
| 9   | Payload terenkripsi, tidak di log      | S9              | Otomatis                                                        |
| 10  | Restore backup cocok dengan ledger     | `ops:reconcile` | Manual: `docs/ops/restore-drill.md`                             |

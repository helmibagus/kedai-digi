# Pengujian keamanan & penetration test (PRD §19, §27)

## Yang diuji otomatis di CI

| Area                                                                        | Test                                                                    |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| IDOR pesanan, invoice, tiket, data pengiriman                               | `prd-scenarios` S7, E2E `support-admin`                                 |
| Permission matrix di server, termasuk pemanggilan library langsung          | `permissions.test.ts`, S8 (`assertActorCan` membaca role dari database) |
| Webhook: tanda tangan HMAC, jendela waktu, idempotensi                      | `payment.test.ts`, S1, E2E `public`                                     |
| Cron tanpa `CRON_SECRET` ditolak                                            | E2E `public`                                                            |
| Header keamanan (CSP, HSTS, nosniff, frame-ancestors, tanpa `x-powered-by`) | E2E `public`                                                            |
| Enkripsi data pengiriman, tidak bocor ke ApiLog/AuditLog/EmailLog/JobRun    | `orders.test.ts`, S9                                                    |
| Ledger append-only & saldo tidak negatif di level database                  | CI job `database`                                                       |
| Turnstile gagal tertutup                                                    | `turnstile.test.ts`                                                     |
| Kerentanan dependency (high/critical)                                       | CI job `security` (`pnpm audit --prod`)                                 |

## Penetration test sebelum peluncuran publik

Dilakukan oleh pihak ketiga atau minimal satu orang di luar pengembang, terhadap **staging/preview dengan database terpisah**. Jangan lakukan terhadap production yang berisi data pelanggan. Ruang lingkup (OWASP ASVS L2):

1. **Autentikasi:** brute force (lockout 5×/15 menit, Turnstile setelah 2× gagal), enumerasi email pada login/registrasi/lupa password (respons harus sama), reset token sekali pakai & kedaluwarsa, replay kode TOTP, sesi dicabut setelah ganti password.
2. **Otorisasi:** ganti `orderNumber`, `ticketNumber`, `depositId`, `itemId` milik akun lain. Panggil Server Action admin dengan sesi CUSTOMER/SUPPORT. Staf tanpa 2FA tidak boleh lolos.
3. **Uang:** race condition checkout dan deposit (banyak request paralel), nominal negatif atau sangat besar, ubah harga di form checkout (server memakai harga sendiri), replay webhook, webhook dengan nominal berbeda, deposit setelah kedaluwarsa.
4. **Input:** XSS di nama, tiket, dan artikel blog (markdown disanitasi), HTML deskripsi supplier, open redirect `callbackUrl`, upload/URL gambar.
5. **Header & konfigurasi:** CSP, cookie `Secure`/`HttpOnly`/`SameSite`, CORS, source map publik, halaman error tanpa stack trace.
6. **Data:** data pengiriman tidak muncul di log, email, atau respons admin tanpa alasan. Ekspor CSV hanya untuk role yang berhak.

Laporan: temuan, tingkat (critical/high/medium/low), langkah reproduksi. Temuan critical/high harus ditutup sebelum peluncuran publik. Medium boleh dijadwalkan dengan tanggal.

## Catatan yang sudah diketahui

- CSP memakai `'unsafe-inline'` untuk script agar halaman publik bisa di-prerender (PPR). Mitigasi: tidak ada HTML pengguna yang dirender tanpa sanitasi. Migrasi ke CSP berbasis nonce dicatat sebagai tindak lanjut.
- Rate limit memakai tabel Postgres (fixed window). Untuk trafik besar, pindahkan ke Upstash Redis.

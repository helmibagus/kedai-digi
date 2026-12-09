# Runbook deploy production

Dokumen ini untuk peluncuran pertama dan setiap rilis berikutnya. Semua perubahan masuk lewat PR, tidak pernah langsung ke `main`.

## 1. Sekali saja sebelum peluncuran pertama

| #   | Langkah                                                                                                                                               | Siapa               | Catatan                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------- |
| 1   | Merge PR fase secara berurutan (#1 → #8)                                                                                                              | Pemilik             | Base PR berikutnya otomatis pindah ke `main`. Tunggu CI hijau di setiap PR. |
| 2   | Domain produksi di Vercel → Domains                                                                                                                   | Pemilik             | Set `APP_URL` & `NEXT_PUBLIC_APP_URL` ke `https://<domain>`.                |
| 3   | Env Production di Vercel (tipe **Sensitive** untuk rahasia)                                                                                           | Pemilik             | Daftar di §3. Jangan pernah ditempel di chat atau di-commit.                |
| 4   | Akun SUPER_ADMIN pertama: `pnpm admin:create --email=… --name=…`, lalu aktifkan 2FA                                                                   | Pemilik             | Link sekali pakai berlaku 1 jam.                                            |
| 5   | QRISGate: isi kunci, URL webhook `https://<domain>/api/webhooks/payment/qrisgate`, lalu nyalakan QRIS di `/admin/pembayaran` dengan batas soft launch | Pemilik             | Lihat README bagian Pembayaran.                                             |
| 6   | Cloudflare Turnstile: buat widget untuk domain, isi `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`                                         | Pemilik             | Tanpa ini registrasi tidak terlindungi bot.                                 |
| 7   | Resend: verifikasi domain (SPF, DKIM), set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`                                                    | Pemilik             |                                                                             |
| 8   | Isi halaman legal (S&K, privasi, refund, produk, tentang kami, kontak) dan identitas usaha di footer                                                  | Pemilik + konsultan | `docs/qa/kepatuhan.md`.                                                     |
| 9   | Kurasi produk & FAQ di admin                                                                                                                          | Admin               | Produk sinkronisasi tidak tampil sebelum APPROVED.                          |
| 10  | Uji restore backup sekali (`docs/ops/restore-drill.md`)                                                                                               | Pemilik             | Skenario wajib PRD §27 no. 10.                                              |

## 2. Setiap rilis

1. CI hijau di PR: lint, typecheck, unit, integration (Postgres), E2E (Playwright), audit dependency, drift migrasi.
2. **Migrasi harus aditif.** Build Production menjalankan `prisma migrate deploy` otomatis (`scripts/vercel-build.sh`), Preview tidak. Karena Preview memakai database production, PR dengan migrasi baru harus diterapkan dulu sebelum Preview-nya diuji. Kode lama juga harus tetap jalan di schema baru (tambah kolom/tabel; jangan rename/drop di rilis yang sama). Cek status:
   ```bash
   DATABASE_URL=<direct url production> pnpm db:migrate:status
   ```
3. Cek kesiapan (hanya membaca, tidak mencetak rahasia):
   ```bash
   vercel env pull .env.production.local --environment=production   # file ini di-gitignore
   pnpm ops:preflight
   ```
   Semua item `[wajib]` harus ✓ sebelum peluncuran publik.
4. Merge PR ke `main` → Vercel membangun Production otomatis.
5. Smoke test production (±5 menit):
   - `/api/health` → `ok`.
   - Beranda, `/produk`, satu halaman produk, `/sitemap.xml`, `/robots.txt` (harus `Allow` di production).
   - Login SUPER_ADMIN dengan 2FA → `/admin` tanpa error.
   - Deposit QRIS Rp10.000 dengan akun uji → saldo masuk sekali.
   - Beli satu produk termurah → data terkirim → `pnpm ops:reconcile` cocok.
6. Pantau 30 menit pertama: Sentry, `/admin/log` (API & job), email alert.

## 3. Environment production

| Variabel                                                    | Wajib | Keterangan                                                                                                                                                      |
| ----------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_ENV`, `NEXT_PUBLIC_APP_ENV`                            | ✓     | `production`                                                                                                                                                    |
| `APP_URL`, `NEXT_PUBLIC_APP_URL`                            | ✓     | `https://<domain>`                                                                                                                                              |
| `DATABASE_URL`, `DIRECT_URL`                                | ✓     | Dari integrasi Supabase (pooler + direct)                                                                                                                       |
| `AUTH_SECRET`, `HASH_PEPPER`, `ENCRYPTION_KEYS`             | ✓     | `pnpm keys:generate`. **ENCRYPTION_KEYS tidak boleh hilang**: tanpa kunci lama, data pesanan terenkripsi tidak bisa dibuka. Simpan salinan di password manager. |
| `CRON_SECRET`                                               | ✓     | Dipakai Vercel Cron                                                                                                                                             |
| `HSTOCKPLUS_API_KEY`                                        | ✓     |                                                                                                                                                                 |
| `QRISGATE_API_KEY`, `QRISGATE_WEBHOOK_SECRET`               | ✓     |                                                                                                                                                                 |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`    | ✓     |                                                                                                                                                                 |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`            | ✓     |                                                                                                                                                                 |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | saran |                                                                                                                                                                 |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALERT_CHAT_ID`              | saran | Alert operasional                                                                                                                                               |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID`, `GOOGLE_SITE_VERIFICATION` | saran | GA hanya aktif setelah pengunjung menyetujui cookie                                                                                                             |

## 4. Rollback

- **Kode:** Vercel → Deployments → deployment sebelumnya → _Instant Rollback_. Aman karena migrasi selalu aditif.
- **Migrasi:** jangan dibalik manual di production. Buat migrasi perbaikan baru lewat PR.
- **Pembayaran bermasalah:** matikan QRIS di `/admin/pembayaran` atau nyalakan maintenance mode di `/admin/pengaturan` (deposit & checkout tertutup, katalog tetap tampil).
- **Supplier bermasalah:** pesanan berstatus UNKNOWN tidak pernah dikirim ulang otomatis. Cek manual di dashboard HStockPlus, lalu tandai selesai atau refund dari `/admin/pesanan`.

## 5. Cron (vercel.json)

| Path                          | Jadwal (UTC)  | WIB   |
| ----------------------------- | ------------- | ----- |
| `/api/cron/sync-products`     | `0 20 * * *`  | 03.00 |
| `/api/cron/localize-products` | `30 20 * * *` | 03.30 |

Paket Hobby hanya mengizinkan cron harian. Sinkronisasi status pesanan juga berjalan saat halaman pesanan dibuka dan dari antrean admin. Jika volume naik, pindah ke Pro agar cron bisa per 5–15 menit.

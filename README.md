# Kedai Digi

**Kedai produk digital, langsung jadi.** Marketplace produk digital untuk pasar Indonesia (PRD v1.4).

Repo ini berisi **Phase 1 — Foundation**: fondasi aplikasi, database, autentikasi, keamanan, dan observability.
Fitur marketplace, wallet, pembayaran QRIS, dan pesanan dibangun di phase berikutnya (PRD §25).

## Stack

| Komponen      | Teknologi                                                         |
| ------------- | ----------------------------------------------------------------- |
| Framework     | Next.js 16 (App Router, Cache Components) + React 19, TypeScript  |
| UI            | Tailwind CSS 4 + komponen shadcn/ui dengan token brand Kedai Digi |
| Database      | PostgreSQL di Supabase, Prisma 7 (driver adapter `pg`)            |
| Auth          | Auth.js v5 (Credentials), sesi tercatat di DB, 2FA TOTP           |
| Email         | Resend + React Email                                              |
| Observability | Sentry (data sensitif di-scrub), log JSON (pino) dengan requestId |
| Test          | Vitest                                                            |

## Menjalankan lokal

```bash
pnpm install
cp .env.example .env          # isi DATABASE_URL / DIRECT_URL
pnpm keys:generate            # tempel hasilnya ke .env
pnpm db:migrate:deploy        # terapkan migrasi
pnpm dev
```

Dengan `EMAIL_PROVIDER=console`, email (termasuk link verifikasi) tampil di log server.

### Akun Super Admin pertama

```bash
pnpm admin:create --email=owner@kedaidigi.com --name="Nama Pemilik"
```

Skrip mencetak link sekali pakai (berlaku 1 jam) untuk membuat password. Setelah login, 2FA wajib
diaktifkan di `/admin/security` sebelum fitur admin lain bisa dibuka.

## Perintah

| Perintah                    | Fungsi                                                              |
| --------------------------- | ------------------------------------------------------------------- |
| `pnpm lint`                 | ESLint                                                              |
| `pnpm typecheck`            | Generate Prisma client + route types, lalu `tsc --noEmit`           |
| `pnpm test`                 | Unit test (Vitest)                                                  |
| `pnpm build`                | Build produksi                                                      |
| `pnpm db:migrate:deploy`    | Terapkan migrasi (dijalankan juga oleh `vercel-build`)              |
| `pnpm db:drift`             | Gagal jika database ≠ `schema.prisma` (dipakai CI)                  |
| `pnpm keys:generate`        | Buat `AUTH_SECRET`, `ENCRYPTION_KEYS`, `HASH_PEPPER`, `CRON_SECRET` |
| `pnpm test:integration`     | Integration test dengan Postgres (`TEST_DATABASE_URL`)              |
| `pnpm e2e:seed`, `pnpm e2e` | E2E Playwright (database kosong termigrasi, lihat Phase 8)          |
| `pnpm ops:reconcile`        | Cocokkan semua saldo dengan ledger (exit 1 bila selisih)            |
| `pnpm ops:preflight`        | Cek kesiapan production (env, legal, 2FA, migrasi, ledger)          |

## Struktur

Tiga lapisan dengan batas yang dicek ESLint. Detail, aturan impor, dan peta domain ada di
[`docs/arsitektur.md`](docs/arsitektur.md).

```
prisma/                    DATABASE
  schema.prisma            43 model (PRD §16)
  migrations/              SQL aditif, ditulis tangan; RLS di semua tabel
src/
  app/                     FRONTEND: halaman, layout, Server Action tipis, route handler (webhook, cron, health)
  components/              FRONTEND: UI (shadcn/ui), logo, form
  server/                  BACKEND: logika bisnis per domain, satu-satunya akses database (db.ts)
    auth/ catalog/ wallet/ payment/ orders/ supplier/ support/ content/ admin/ ops/ ...
  shared/                  Kode murni yang aman di browser & server (format Rupiah/WIB, cn, aturan tiket)
  auth.ts, auth.config.ts  Auth.js: login, sesi DB, lockout, 2FA
  proxy.ts                 requestId + pengalihan cepat (bukan satu-satunya kontrol akses)
public/brand/              Logo resmi dari design system Kedai Digi
```

## Keamanan yang sudah diterapkan

- **Permission matrix** (PRD §6.4) di `src/server/auth/permissions.ts`, diperiksa di server lewat DAL
  (`requireStaff`, `requirePermission`). Maker-checker: pengaju tidak bisa menyetujui pengajuannya sendiri.
- **2FA TOTP** wajib untuk ADMIN & SUPER_ADMIN, opsional untuk pelanggan. Secret terenkripsi AES-256-GCM,
  kode anti-replay, 10 kode pemulihan sekali pakai (disimpan sebagai HMAC).
- **Sesi** tercatat di tabel `Session`, bisa dicabut, sesi staff 12 jam vs pelanggan 30 hari.
  Ganti password atau "keluar dari semua perangkat" membatalkan semua sesi.
- **Lockout** 15 menit setelah 5 login gagal per akun (PRD §19.1); batas per IP dibuat lebih longgar (20)
  agar pelanggan di balik CGNAT operator seluler tidak ikut terkunci.
- **Cloudflare Turnstile** di registrasi, lupa password, dan login setelah 2× gagal (per akun/IP, 15 menit).
  Aktif bila `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` terpasang; verifikasi gagal tertutup.
- **Operasi uang** (adjustment, kredit manual deposit, buka data pesanan oleh staf) memeriksa role pelaku
  langsung dari database di lapisan library, bukan hanya di Server Action.
- **Password** Argon2id. Token verifikasi/reset hanya disimpan sebagai HMAC dan sekali pakai.
- **Enkripsi** `encryptSecret(plaintext, context)`: AES-256-GCM, IV acak, AAD per record, rotasi kunci
  lewat `ENCRYPTION_KEYS`.
- **Database**: saldo tidak bisa negatif, ledger (`WalletTransaction`), `AuditLog`, dan `DeliveryAccessLog`
  append-only (trigger), satu kredit per referensi (unique), RLS aktif di semua tabel agar tidak terbuka
  lewat Supabase Data API. User tidak pernah di-hard-delete (dianonimkan), sesuai retensi data keuangan.
- **Header**: CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy; area privat `noindex`.
- **Log & Sentry**: password, token, secret, kredensial, kode voucher, dan envelope terenkripsi di-redact.

## Pembayaran (QRIS)

Gateway: **QRISGate** (`src/server/payment/qrisgate.ts`) lewat antarmuka `PaymentAdapter`, sehingga bisa
diganti/ditambah gateway lain tanpa mengubah alur deposit.

- Aktif bila `QRISGATE_API_KEY` + `QRISGATE_WEBHOOK_SECRET` terpasang **dan** "Aktifkan deposit QRIS" dicentang
  di **Admin → Pembayaran**. Di development tanpa key dipakai gateway tiruan (bisa simulasi bayar);
  di Preview/Production tidak pernah.
- Webhook: `POST /api/webhooks/payment/qrisgate`, diverifikasi HMAC-SHA256 dari body mentah + batas 5 menit,
  idempoten per `X-QRISGate-Delivery-Id`; saldo hanya dikredit sekali per deposit (ledger unik).
- Nominal tagihan = nominal + kode unik Rp1–20; kode unik ikut masuk saldo. Webhook dengan nominal berbeda,
  atau yang datang setelah kedaluwarsa/dibatalkan, masuk antrean **Perlu ditinjau** (PRD §7.7).
- QRISGate tidak punya API cek status. Pembayaran yang tidak ter-webhook dicari dengan kode `DEP-…` di
  **Admin → Deposit**, dicocokkan dengan mutasi aplikasi merchant, lalu **Kreditkan manual**
  (re-auth + AuditLog).
- Batas (Admin → Pembayaran): minimum Rp10.000, maksimum Rp1.000.000 per transaksi, Rp3.000.000 per
  pelanggan per hari, maksimal 3 deposit menunggu bayar.
- Binance Pay & crypto (PRD §7.3–7.4): belum didaftarkan (feature flag OFF).

## Pesanan (checkout saldo → HStockPlus)

- Checkout `/checkout/[slug]`: harga, stok realtime, dan saldo dicek ulang di server; pelanggan wajib
  menyetujui "tanpa garansi". Order + item (snapshot harga & modal) + invoice + debit saldo dibuat dalam
  satu transaksi; klik ganda aman (idempotency key).
- Pengiriman ke supplier **tepat sekali** (`SupplierOrder` QUEUED → SENDING, tidak pernah diulang
  otomatis karena HStockPlus tidak punya kunci idempotensi):
  - ditolak supplier → FAILED + refund penuh otomatis;
  - timeout/putus → **UNKNOWN**, tanpa refund sampai admin mengecek di dashboard HStockPlus lalu
    "Hubungkan nomor pesanan" atau "gagal & refund" (Admin → Pesanan);
  - Partial → refund unit yang tidak terproses.
- Data akun disimpan terenkripsi AES-256-GCM (konteks per item), tersamar sampai pelanggan menekan
  "Lihat data"; setiap pembukaan tercatat di `DeliveryAccessLog`. SUPER_ADMIN bisa membuka untuk support
  dengan alasan + re-auth (AuditLog). Data akun tidak pernah masuk ApiLog, log aplikasi, atau email.
- Status supplier diperbarui saat halaman pesanan dibuka (`after()` + auto-refresh), tombol admin, dan
  cron harian (`orders-sync`). Paket Vercel Pro memungkinkan cron 5 menit sesuai PRD §12.

## Admin & operasional (Phase 6)

- **Ringkasan** `/admin`: antrian kerja sesuai role (pesanan perlu dicek, tiket, deposit, adjustment, harga,
  kurasi) + angka 30 hari (penjualan bersih, laba kotor, deposit, saldo pelanggan, saldo HStockPlus, status QRIS).
- **Pelanggan** `/admin/pelanggan`: ledger, pesanan, deposit, tiket, catatan internal; bekukan wallet / tangguhkan
  akun (alasan + re-auth + AuditLog), kirim ulang verifikasi, reset 2FA (SUPER_ADMIN). Hanya akun CUSTOMER.
- **Tiket** pelanggan `/dashboard/bantuan`, staf `/admin/tiket`: prioritas otomatis (dana → HIGH, dugaan
  peretasan → URGENT + alert), template balasan, catatan internal, email berisi link saja, peringatan & penolakan
  pesan yang berisi password/OTP.
- **Laporan** `/admin/laporan` (+ CSV): penjualan kotor/bersih, refund, modal, laba kotor per hari WIB, deposit,
  produk terlaris, statistik tiket.
- **Log** `/admin/log`: audit, API, job, email.
- **Pengaturan** `/admin/pengaturan` (SUPER_ADMIN): maintenance mode (menutup deposit & checkout), ambang saldo
  supplier, alert uji.
- **Alert** (email SUPER_ADMIN/FINANCE, + Telegram bila `TELEGRAM_BOT_TOKEN` & `TELEGRAM_ALERT_CHAT_ID`): saldo
  supplier rendah, pesanan UNKNOWN, supplier menolak karena saldo, job gagal 2× berturut-turut, selisih
  rekonsiliasi, webhook gagal verifikasi berulang, tiket mendesak. Tiap alert dibatasi (dedupe).

## SEO & konten (Phase 7)

- **Metadata**: judul/deskripsi per halaman, canonical, Open Graph image dinamis (beranda, produk, artikel),
  bahasa `id-ID`. Halaman privat (`/admin`, `/dashboard`, `/checkout`, auth) `noindex`.
- **robots.txt** hanya mengizinkan indexing saat `NEXT_PUBLIC_APP_ENV=production`; Preview selalu disallow.
- **Sitemap** `/sitemap.xml`: beranda, katalog, blog, FAQ (bila ada yang terbit), semua artikel terbit, semua
  produk yang tampil — termasuk yang stok habis (halaman tetap ada, tombol beli nonaktif, `OutOfStock`).
- **Structured data**: Organization + WebSite (SearchAction) di beranda, Product/Offer + BreadcrumbList di
  produk, BreadcrumbList di kategori, FAQPage di `/faq`, Article di blog.
- **CMS** `/admin/konten`: artikel markdown (disanitasi, link eksternal `nofollow`), jadwal terbit, slug terkunci
  setelah terbit, tautan ke produk/kategori ditampilkan sebagai "Disebut di artikel ini"; FAQ bisa diurutkan,
  dengan 10 contoh draft yang bisa diimpor.
- **Env opsional**: `NEXT_PUBLIC_GA_MEASUREMENT_ID` (GA4, hanya production; CSP ikut dibuka otomatis,
  tidak melacak halaman privat) dan `GOOGLE_SITE_VERIFICATION` (meta tag Search Console).

## Testing & deployment (Phase 8)

- **Skenario wajib PRD §27** satu per satu di `tests/integration/prd-scenarios.test.ts` (skenario 6 direct pay
  menunggu fiturnya dibangun; skenario 10 restore lewat `docs/ops/restore-drill.md`).
- **E2E** (`tests/e2e`, Playwright): publik/SEO/header, registrasi, deposit QRIS tiruan → checkout → buka data,
  supplier menolak → refund, tiket, IDOR, permission SUPPORT, admin 2FA, mobile tanpa scroll horizontal.
  Lokal: database kosong termigrasi + env development dengan `HSTOCKPLUS_BASE_URL=http://127.0.0.1:4555/api/v2`,
  lalu `pnpm e2e:seed && pnpm build && pnpm e2e` (HStockPlus tiruan dijalankan otomatis).
- **Load test** k6 di `tests/load` (katalog, webhook, checkout), dijalankan manual lewat workflow
  _Load test (k6)_ terhadap staging/preview.
- **CI**: lint, typecheck, unit, build, migrasi + drift + integration, E2E, `pnpm audit --prod`.
- **Dokumen**: `docs/deploy/production.md` (runbook & rollback), `docs/qa/uat-checklist.md` (§26),
  `docs/qa/kepatuhan.md` (§20), `docs/qa/keamanan.md` (pentest), `docs/ops/restore-drill.md`.
- **Cookie consent**: GA4 hanya dimuat setelah pengunjung menekan "Izinkan" (PRD §20).

## Soft launch & hypercare (Phase 9)

- **Pendaftaran dengan kode undangan** dan kuota pelanggan (Admin → Pengaturan → Soft launch). Kode hanya
  disimpan sebagai HMAC; kuota baru dicek setelah kode valid. Tanpa pengaturan, pendaftaran tetap terbuka.
- **Admin → Hypercare**: cek harian (rekonsiliasi, job gagal, pesanan UNKNOWN, deposit review, tiket, error
  supplier/gateway), aktivitas 24 jam, dan syarat otomatis peluncuran publik setelah 14 hari.
- **Pengajuan refund maker-checker**: SUPPORT mengajukan dari detail pesanan, FINANCE/ADMIN/SUPER_ADMIN (bukan
  pengaju) menyetujui dengan re-auth atau menolak. Saldo baru bergerak saat disetujui; total pengajuan terbuka +
  refund selesai tidak bisa melebihi nilai item. Antrean di Ringkasan, Hypercare, dan filter _Refund diajukan_.
- **Halaman legal** (S&K, Privasi, Refund, Produk, Tentang, Kontak) berisi draf lengkap yang membaca identitas usaha
  dari Admin → Pengaturan; tetap draf & `noindex` sampai semua field terisi. Data pesanan dihapus otomatis setelah
  masa simpan (job harian `delivery-purge`).
- **Hak data pribadi**: pelanggan bisa mengunduh datanya (JSON) dan menghapus akun sendiri (anonimisasi, ledger
  tetap utuh) di Akun → Keamanan akun.
- **Keamanan & fraud (PRD 19)**: daftar blokir email/domain/IP untuk registrasi & login pelanggan (Admin →
  Pengaturan), sinyal risiko di detail pelanggan (IP sama, refund manual berulang), batas 30 pesanan/jam,
  10 deposit/jam, 30 buka data/jam per pengguna.
- **Laporan (PRD 24)**: sukses/gagal pembayaran, biaya gateway, konversi, galat API supplier, saldo belum terpakai.
  **Event GA4** sign_up, login, view_item_list, view_item, begin_checkout, deposit_created, add_payment_info,
  deposit_paid, purchase, refund (hanya setelah persetujuan cookie, tanpa data pribadi).
- **Konten produk** diedit manual oleh admin; lokalisasi AI (AI Gateway) sudah dihapus.
- **Header toko** menampilkan saldo + _Akun_ untuk pelanggan, _Admin_ untuk staf, dan _Masuk/Daftar_ untuk tamu.
- **CI** hanya memakai action milik GitHub (pnpm lewat Corepack).
- **Dokumen**: `docs/ops/hypercare.md` (persiapan, rutinitas harian, evaluasi hari ke-14) dan
  `docs/ops/runbook-insiden.md` (gateway mati, supplier mati, selisih saldo, kebocoran data, DNS, post-mortem).

## Database & migrasi

Migrasi ada di `prisma/migrations` dan sudah diterapkan ke Supabase project `kedai-digi`.

Di Vercel, koneksi database diisi oleh **integrasi Supabase–Vercel** (`POSTGRES_PRISMA_URL` untuk runtime,
`POSTGRES_URL_NON_POOLING` untuk migrasi); `DATABASE_URL`/`DIRECT_URL` eksplisit tetap diutamakan bila diset.
`vercel-build` (`scripts/vercel-build.sh`) menjalankan `prisma migrate deploy` **hanya di Production**.
Preview memakai database production (keputusan 7 Des 2026), sehingga build Preview tidak pernah menjalankan
migrasi. `prisma db push` tidak boleh dipakai di production. `APP_URL` boleh dikosongkan di Vercel; nilainya
diambil dari URL deployment.

## Branding

Token warna, tipografi, radius, dan shadow di `src/app/globals.css` mengikuti design system **Kedai Digi**.
Font Plus Jakarta Sans & JetBrains Mono di-host sendiri (`src/app/fonts`, lisensi OFL).
Logo di `public/brand` identik dengan aset design system; jangan diubah warnanya atau diketik ulang.

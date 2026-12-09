# Arsitektur & struktur kode

Kedai Digi adalah satu aplikasi Next.js (App Router) yang berjalan di Vercel dan memakai satu database
Postgres di Supabase. Frontend dan backend ada di satu repo dan satu deploy, tetapi dipisah tegas per
folder. Batasnya dijaga ESLint (`eslint.config.mjs`) dan modul `server-only`, jadi pelanggaran gagal di
`pnpm lint` atau `pnpm build`, tidak hanya di review.

```
Browser
  │  HTML/RSC, form (Server Action), fetch
  ▼
┌─────────────────────────── FRONTEND ───────────────────────────┐
│ src/app/          routing: halaman, layout, Server Action, API │
│ src/components/   komponen UI (server & client)                │
└──────────────┬─────────────────────────────────────────────────┘
               │ memanggil fungsi, tidak pernah query langsung
               ▼
┌─────────────────────────── BACKEND ────────────────────────────┐
│ src/server/       logika bisnis per domain, integrasi, auth    │
│   └─ db.ts        satu-satunya Prisma client                   │
└──────────────┬─────────────────────────────────────────────────┘
               ▼
┌─────────────────────────── DATABASE ───────────────────────────┐
│ prisma/schema.prisma   43 model                                │
│ prisma/migrations/     SQL ditulis tangan, aditif, RLS aktif   │
│ Supabase Postgres 17   trigger: saldo ≥ 0, ledger append-only  │
└────────────────────────────────────────────────────────────────┘

src/shared/   kode murni yang aman di browser maupun server (dipakai kedua sisi)
```

## Aturan lapisan

| Lapisan  | Folder                      | Boleh mengimpor                                       | Dilarang (dicek ESLint)                                             |
| -------- | --------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------- |
| Frontend | `src/app`, `src/components` | `@/server/*`, `@/shared/*`, `import type` dari Prisma | `@/server/db`, `@prisma/*`, impor nilai dari `@/generated/prisma/*` |
| Backend  | `src/server`                | `@/server/*`, `@/shared/*`, Prisma                    | `@/app/*`                                                           |
| Bersama  | `src/shared`                | paket npm yang aman di browser                        | `@/server/*`, `@/app/*`, `@/components/*`, `server-only`, `node:*`  |
| Database | `prisma/`                   |                                                       | Diubah hanya lewat migrasi (lihat README)                           |

Aturan tambahan yang dijaga runtime:

- Setiap file `src/server` yang menyentuh database, rahasia, atau jaringan diawali `import "server-only"`.
  Bila komponen client mengimpornya, `next build` gagal.
- File pure di `src/server` (mis. `orders/rules.ts`, `catalog/pricing.ts`) sengaja tanpa
  `server-only` agar mudah diuji. Mereka tetap backend: komponen client tidak memakainya.
- Komponen client (`"use client"`) hanya boleh mengimpor `@/shared/*` dan komponen lain.

## Peran tiap bagian frontend

- **Halaman (`page.tsx`)**: cek izin (`requireUser`, `requirePermission`), panggil fungsi
  `src/server/*/queries.ts`, lalu render. Tidak ada `db.` di halaman.
- **Server Action (`actions.ts`)**: adaptor tipis. Urutannya cek izin → validasi form (zod) → re-auth bila
  aksi uang → panggil fungsi domain → `redirect` dengan pesan. Aturan bisnis tidak ditulis di sini.
- **Route handler (`route.ts`)**: webhook, cron, health, unduh file. Sama: verifikasi, lalu panggil `src/server`.
- **Komponen**: tampilan. Komponen server boleh memanggil fungsi baca `src/server` (mis. header membaca saldo).

## Peta domain backend (`src/server`)

| Domain                                               | Isi utama                                                                                                                                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth/`                                              | Sesi, izin per role (`permissions.ts`), 2FA, re-auth, rate limit, token, registrasi & reset (`accounts.ts`)                                                                        |
| `catalog/`                                           | Sinkron HStockPlus, harga berjenjang, kurs, edit konten produk, query katalog publik Sinkron HStockPlus, harga berjenjang, kurs, lokalisasi AI, query katalog publik & admin admin |
| `wallet/`                                            | Ledger (`postToWallet`), deposit/refund/adjustment (`operations.ts`), rekonsiliasi, query                                                                                          |
| `payment/`                                           | Adapter QRISGate & tiruan, webhook HMAC, deposit, query pembayaran admin                                                                                                           |
| `orders/`                                            | Checkout, pengiriman ke supplier, data terenkripsi, refund maker-checker, query                                                                                                    |
| `supplier/`                                          | Adapter HStockPlus & tiruan                                                                                                                                                        |
| `support/`                                           | Tiket                                                                                                                                                                              |
| `content/`                                           | Blog & FAQ                                                                                                                                                                         |
| `admin/`                                             | Ringkasan, metrik, pelanggan                                                                                                                                                       |
| `ops/`                                               | Maintenance, alert, soft launch, hypercare, SiteSetting, health                                                                                                                    |
| `observability/`                                     | Logger, redaksi, query log admin                                                                                                                                                   |
| `crypto/`, `security/`, `email/`, `seo/`             | Enkripsi AES-GCM, Turnstile, email Resend, JSON-LD                                                                                                                                 |
| `db.ts`, `env.ts`, `audit.ts`, `jobs.ts`, `lease.ts` | Prisma client, env tervalidasi, AuditLog, JobRun, kunci lease                                                                                                                      |

`src/shared`: `utils.ts` (`cn`), `format.ts` (Rupiah & tanggal WIB), `support/rules.ts`,
`orders/account-format.ts`.

## Contoh alur: pelanggan membeli dengan saldo

1. `src/app/(public)/checkout/[slug]/page.tsx` (frontend) memanggil `getWalletBalance` dan menampilkan ringkasan.
2. Form mengirim Server Action di `src/app/(public)/checkout/[slug]/actions.ts`, yang memvalidasi input lalu
   memanggil `placeWalletOrder` di `src/server/orders/checkout.ts`.
3. Backend mengunci wallet (`SELECT … FOR UPDATE`), mendebit lewat ledger, membuat Order, lalu mengirim ke
   supplier lewat `src/server/supplier/hstockplus.ts`.
4. Database menolak saldo negatif dan perubahan ledger lewat trigger, sebagai lapisan pengaman terakhir.

## Menambah fitur baru

1. Tabel/kolom baru → migrasi aditif di `prisma/migrations` (lihat README, bagian Database & migrasi).
2. Logika & query → fungsi di `src/server/<domain>/`. Mulai dengan `import "server-only"`; aturan murni
   dipisah ke file tanpa akses DB agar bisa diuji unit.
3. Tampilan → halaman/komponen yang memanggil fungsi tadi. Aksi tulis lewat Server Action tipis.
4. Test → unit untuk aturan murni (`*.test.ts` di sebelah file), integration di `tests/integration` untuk
   yang menyentuh database, E2E di `tests/e2e` untuk alur pengguna.

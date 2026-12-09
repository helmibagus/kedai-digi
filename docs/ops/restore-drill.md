# Uji restore backup (PRD §27 skenario 10)

Tujuan: membuktikan backup database bisa dipulihkan dan saldo hasil restore cocok dengan ledger. Jalankan **sebelum peluncuran publik**, lalu setiap 3 bulan. Jangan pernah me-restore ke database production yang sedang berjalan.

## Sumber backup

| Paket Supabase | Backup                                    | Cara restore untuk uji                                                                                  |
| -------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Free           | Tidak ada backup yang bisa diunduh        | Pakai `pg_dump` manual mingguan (di bawah). **Disarankan naik ke Pro sebelum menerima uang pelanggan.** |
| Pro            | Backup harian 7 hari, PITR sebagai add-on | Dashboard → Database → Backups → _Restore to new project_                                               |

## A. Backup manual (paket Free, atau sebagai salinan kedua)

Di komputer pemilik, dengan direct connection string dari Supabase → Connect (jangan ditempel di chat atau di-commit):

```bash
export PROD_DIRECT_URL='postgresql://…'          # hanya di shell ini
pg_dump "$PROD_DIRECT_URL" --format=custom --no-owner --no-privileges \
  --exclude-schema='auth|storage|realtime|supabase_*|extensions|graphql*|pgsodium*|vault' \
  --file="kedai-$(date +%F).dump"
```

Simpan file `.dump` terenkripsi, misalnya di drive pribadi dengan enkripsi. Isinya data pelanggan, perlakukan sebagai rahasia. Data pesanan di dalamnya sudah terenkripsi AES-256-GCM, tetapi **`ENCRYPTION_KEYS` harus disimpan terpisah**. Tanpa kunci itu, data pesanan hasil restore tidak bisa dibuka.

## B. Restore ke database uji

1. Siapkan database kosong: project Supabase baru (Free cukup) atau Postgres 17 lokal.
2. Restore:
   ```bash
   export DRILL_URL='postgresql://…'               # database UJI, bukan production
   pg_restore --no-owner --no-privileges --dbname="$DRILL_URL" kedai-YYYY-MM-DD.dump
   ```
   Untuk paket Pro, gunakan _Restore to new project_ lalu ambil connection string project baru itu.
3. Verifikasi (hanya membaca, ditambah satu baris `JobRun`):
   ```bash
   DATABASE_URL="$DRILL_URL" HASH_PEPPER=x AUTH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \
     ENCRYPTION_KEYS="<kunci production>" pnpm ops:reconcile
   DATABASE_URL="$DRILL_URL" pnpm db:migrate:status
   ```
   Lulus bila: `✓ semua saldo cocok dengan ledger`, total saldo sama dengan angka di `/admin/wallet` production pada waktu backup (± transaksi setelahnya), dan semua migrasi tercatat.
4. Cek sampel: jumlah `Order`, `Deposit` berstatus PAID, dan `Invoice` terakhir sama dengan production pada waktu backup.
5. Hapus database uji dan file dump lokal yang tidak diperlukan.

## Catat hasilnya

| Tanggal | Sumber backup | Wallet | Total saldo | Selisih | Durasi restore | Oleh |
| ------- | ------------- | ------ | ----------- | ------- | -------------- | ---- |
|         |               |        |             |         |                |      |

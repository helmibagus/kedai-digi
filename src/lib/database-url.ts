/**
 * Menentukan string koneksi database dari environment.
 *
 * Nama eksplisit (DATABASE_URL / DIRECT_URL) selalu menang. Jika kosong, dipakai variabel
 * yang diisi otomatis oleh integrasi Supabase–Vercel:
 * - runtime  : POSTGRES_PRISMA_URL → POSTGRES_URL (transaction pooler, cocok untuk serverless)
 * - migrasi  : POSTGRES_URL_NON_POOLING (koneksi non-pooler untuk `prisma migrate deploy`)
 *
 * Modul murni tanpa `server-only` agar bisa dipakai prisma.config.ts dan skrip CLI.
 */
type Env = Record<string, string | undefined>;

const first = (...values: Array<string | undefined>) => values.find((v) => v && v.trim() !== "");

export function runtimeDatabaseUrl(e: Env = process.env): string | undefined {
  return first(e.DATABASE_URL, e.POSTGRES_PRISMA_URL, e.POSTGRES_URL);
}

export function migrationDatabaseUrl(e: Env = process.env): string | undefined {
  return first(e.DIRECT_URL, e.POSTGRES_URL_NON_POOLING, e.DATABASE_URL);
}

/**
 * Konfigurasi driver `pg` untuk Prisma adapter.
 *
 * Sertifikat server Supabase ditandatangani CA milik Supabase (bukan CA publik), sehingga
 * `sslmode=require` (yang di `pg` berarti verify-full) gagal dengan "self-signed certificate".
 * Solusi aman: verifikasi dengan CA Supabase dari env DATABASE_CA_CERT (PEM), BUKAN mematikan
 * verifikasi. `sslmode` di URL dihapus karena di `pg` nilai dari URL menimpa opsi `ssl`.
 */
export function pgPoolConfig(
  connectionString: string,
  caCert: string | undefined = process.env.DATABASE_CA_CERT,
): { connectionString: string; ssl?: { ca: string; rejectUnauthorized: true } } {
  const ca = caCert?.replace(/\\n/g, "\n").trim();
  if (!ca) return { connectionString };
  const url = new URL(connectionString);
  for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) {
    url.searchParams.delete(key);
  }
  return { connectionString: url.toString(), ssl: { ca, rejectUnauthorized: true } };
}

#!/usr/bin/env node
/**
 * Membuat nilai acak untuk secret di .env. Jalankan: pnpm keys:generate
 * Jangan pakai nilai yang sama antar environment (development / preview / production).
 */
import { randomBytes } from "node:crypto";

const b64 = (n) => randomBytes(n).toString("base64");

console.log(`# Tempel ke .env (development) atau secret manager (preview/production)
AUTH_SECRET="${b64(32)}"
ENCRYPTION_KEYS="1:${b64(32)}"
HASH_PEPPER="${b64(32)}"
CRON_SECRET="${randomBytes(24).toString("hex")}"
`);
console.error(
  'Rotasi kunci enkripsi: tambahkan versi baru di depan, mis. ENCRYPTION_KEYS="2:<baru>,1:<lama>".\n' +
    "Versi terbesar dipakai untuk enkripsi baru; versi lama tetap dipakai untuk dekripsi data lama.",
);

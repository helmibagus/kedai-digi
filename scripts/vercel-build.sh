#!/usr/bin/env bash
# Build di Vercel: generate Prisma client → migrasi database → next build (PRD 13).
#
# - Production: DIRECT_URL WAJIB ada; migrasi selalu dijalankan sebelum build.
# - Preview:    migrasi hanya jika DIRECT_URL (database preview) diset. Tanpa itu build tetap
#               jalan, sehingga Preview tidak pernah menyentuh database production.
set -euo pipefail

pnpm prisma generate

if [[ "${VERCEL_ENV:-}" == "production" ]]; then
  if [[ -z "${DIRECT_URL:-}" ]]; then
    echo "ERROR: DIRECT_URL belum diset untuk Production; migrasi tidak bisa dijalankan." >&2
    exit 1
  fi
  pnpm prisma migrate deploy
elif [[ -n "${DIRECT_URL:-}" ]]; then
  pnpm prisma migrate deploy
else
  echo "WARN: DIRECT_URL kosong di ${VERCEL_ENV:-local}; migrasi dilewati."
fi

pnpm next build

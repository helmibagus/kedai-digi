-- Level pembeli: potongan harga berdasarkan total belanja.
-- Aditif & idempoten (IF NOT EXISTS) agar aman diterapkan lebih dulu ke database
-- production sebelum deploy, lalu dijalankan ulang oleh `prisma migrate deploy`.

-- Level & total potongan yang berlaku saat pesanan dibuat.
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "loyaltyLevel" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "discountAmount" BIGINT NOT NULL DEFAULT 0;

-- Harga per item sebelum potongan (NULL = tanpa potongan; unitPrice = harga yang dibayar).
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "listUnitPrice" BIGINT;

-- Potongan di invoice (subtotal = harga normal, total = subtotal - discountAmount).
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "discountAmount" BIGINT NOT NULL DEFAULT 0;

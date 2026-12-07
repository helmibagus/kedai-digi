-- CreateEnum
CREATE TYPE "PricingMode" AS ENUM ('FIXED', 'PERCENT', 'CUSTOM');

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "isFeatured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pricingMode" "PricingMode",
ADD COLUMN     "pricingValue" BIGINT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "imageUrl" TEXT,
ADD COLUMN     "pendingSellingPrice" BIGINT,
ADD COLUMN     "pricingMode" "PricingMode",
ADD COLUMN     "pricingValue" BIGINT,
ADD COLUMN     "reviewReason" TEXT,
ADD COLUMN     "soldCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "SupplierProduct" ADD COLUMN     "costIdr" BIGINT;

-- CreateIndex
CREATE INDEX "Product_status_createdAt_idx" ON "Product"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Product_status_soldCount_idx" ON "Product"("status", "soldCount");

-- Pengaman (di luar schema Prisma): nilai aturan harga dan harga tertunda tidak negatif.
ALTER TABLE "Category" ADD CONSTRAINT "Category_pricingValue_nonnegative" CHECK ("pricingValue" IS NULL OR "pricingValue" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_pricingValue_nonnegative" CHECK ("pricingValue" IS NULL OR "pricingValue" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_pendingSellingPrice_nonnegative" CHECK ("pendingSellingPrice" IS NULL OR "pendingSellingPrice" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_soldCount_nonnegative" CHECK ("soldCount" >= 0);

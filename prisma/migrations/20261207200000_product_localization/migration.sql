-- CreateEnum
CREATE TYPE "ContentSource" AS ENUM ('SUPPLIER', 'AI', 'MANUAL');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "contentSource" "ContentSource" NOT NULL DEFAULT 'SUPPLIER',
ADD COLUMN     "highlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "localizedAt" TIMESTAMPTZ(3),
ADD COLUMN     "localizedFromHash" TEXT;

-- CreateIndex
CREATE INDEX "Product_contentSource_idx" ON "Product"("contentSource");

-- Pengaman (di luar schema Prisma): poin "Yang kamu dapat" dibatasi 8.
ALTER TABLE "Product" ADD CONSTRAINT "Product_highlights_max" CHECK (cardinality("highlights") <= 8);

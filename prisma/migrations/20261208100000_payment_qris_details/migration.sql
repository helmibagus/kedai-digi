-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "checkoutUrl" TEXT,
ADD COLUMN     "uniqueCode" BIGINT NOT NULL DEFAULT 0;

-- Kode unik QRIS tidak pernah negatif dan tidak lebih besar dari nominal.
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_uniqueCode_range" CHECK ("uniqueCode" >= 0 AND "uniqueCode" <= "amount");

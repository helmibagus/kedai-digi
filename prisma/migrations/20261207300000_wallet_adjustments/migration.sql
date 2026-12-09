-- CreateEnum
CREATE TYPE "AdjustmentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "frozenReason" TEXT;

-- CreateTable
CREATE TABLE "WalletAdjustment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "walletId" UUID NOT NULL,
    "direction" "TransactionDirection" NOT NULL,
    "amount" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" UUID NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "decisionNote" TEXT,
    "walletTransactionId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WalletAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletAdjustment_walletTransactionId_key" ON "WalletAdjustment"("walletTransactionId");

-- CreateIndex
CREATE INDEX "WalletAdjustment_status_createdAt_idx" ON "WalletAdjustment"("status", "createdAt");

-- CreateIndex
CREATE INDEX "WalletAdjustment_walletId_createdAt_idx" ON "WalletAdjustment"("walletId", "createdAt");

-- AddForeignKey
ALTER TABLE "WalletAdjustment" ADD CONSTRAINT "WalletAdjustment_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletAdjustment" ADD CONSTRAINT "WalletAdjustment_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletAdjustment" ADD CONSTRAINT "WalletAdjustment_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletAdjustment" ADD CONSTRAINT "WalletAdjustment_walletTransactionId_fkey" FOREIGN KEY ("walletTransactionId") REFERENCES "WalletTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Pengaman (di luar schema Prisma)
ALTER TABLE "WalletAdjustment"
  ADD CONSTRAINT "WalletAdjustment_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "WalletAdjustment_reason_present" CHECK (char_length(btrim("reason")) >= 5),
  -- Maker-checker: penyetuju tidak boleh orang yang sama dengan pengaju.
  ADD CONSTRAINT "WalletAdjustment_four_eyes" CHECK ("decidedById" IS NULL OR "decidedById" <> "requestedById"),
  -- Disetujui ⇔ ada entri ledger; status akhir wajib punya pemutus.
  ADD CONSTRAINT "WalletAdjustment_approved_has_tx" CHECK (("status" = 'APPROVED') = ("walletTransactionId" IS NOT NULL)),
  ADD CONSTRAINT "WalletAdjustment_decided_consistent" CHECK (
    ("status" = 'PENDING' AND "decidedById" IS NULL AND "decidedAt" IS NULL)
    OR ("status" = 'CANCELLED' AND "decidedAt" IS NOT NULL)
    OR ("status" IN ('APPROVED', 'REJECTED') AND "decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL)
  );

-- Tabel baru: RLS aktif tanpa policy (sama seperti tabel lain, lihat db_guards).
ALTER TABLE "WalletAdjustment" ENABLE ROW LEVEL SECURITY;

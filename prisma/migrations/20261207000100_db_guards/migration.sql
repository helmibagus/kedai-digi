-- Pengaman di level database yang tidak bisa diekspresikan di schema Prisma.
-- PRD 6.5 (saldo tidak negatif, ledger tidak boleh dihapus), 6.10, 16, 19.

-- ── Nilai uang ─────────────────────────────────────────────────
ALTER TABLE "Wallet"
  ADD CONSTRAINT "Wallet_balance_nonnegative" CHECK ("balance" >= 0);

ALTER TABLE "WalletTransaction"
  ADD CONSTRAINT "WalletTransaction_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "WalletTransaction_balanceAfter_nonnegative" CHECK ("balanceAfter" >= 0),
  ADD CONSTRAINT "WalletTransaction_balance_consistent" CHECK (
    ("direction" = 'CREDIT' AND "balanceAfter" = "balanceBefore" + "amount")
    OR ("direction" = 'DEBIT' AND "balanceAfter" = "balanceBefore" - "amount")
  );

ALTER TABLE "Refund"
  ADD CONSTRAINT "Refund_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "Deposit"
  ADD CONSTRAINT "Deposit_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "Payment_fee_nonnegative" CHECK ("fee" >= 0);

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_totalAmount_nonnegative" CHECK ("totalAmount" >= 0);

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "OrderItem_unitPrice_nonnegative" CHECK ("unitPrice" >= 0);

ALTER TABLE "Product"
  ADD CONSTRAINT "Product_sellingPrice_nonnegative" CHECK ("sellingPrice" >= 0),
  ADD CONSTRAINT "Product_qty_range" CHECK ("minQty" >= 1 AND "maxQty" >= "minQty");

-- ── Append-only: ledger & audit log ───────────────────────────
CREATE OR REPLACE FUNCTION kd_prevent_mutation() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "WalletTransaction_append_only"
  BEFORE UPDATE OR DELETE ON "WalletTransaction"
  FOR EACH ROW EXECUTE FUNCTION kd_prevent_mutation();

CREATE TRIGGER "AuditLog_append_only"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION kd_prevent_mutation();

CREATE TRIGGER "DeliveryAccessLog_append_only"
  BEFORE UPDATE OR DELETE ON "DeliveryAccessLog"
  FOR EACH ROW EXECUTE FUNCTION kd_prevent_mutation();

-- ── Row Level Security ────────────────────────────────────────
-- Aplikasi mengakses database lewat Prisma dengan role pemilik tabel (bypass RLS).
-- RLS diaktifkan tanpa policy agar tabel TIDAK dapat diakses lewat Supabase Data API
-- (role anon/authenticated). Jangan menambah policy tanpa review keamanan.
DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END;
$$;

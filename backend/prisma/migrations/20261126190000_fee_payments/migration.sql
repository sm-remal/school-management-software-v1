-- Payments, receipts and fines (Phase 8 step 4). See docs/FEES.md.
-- Client decisions (2026-11-25): the office records cash and bank receipts;
-- receipt numbers look like MUGDA-26-000001; there is no automatic late fine,
-- the admin adds a fine by hand.

-- AlterTable
ALTER TABLE "FeePayment" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "FeeFine" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "addedById" UUID,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "waivedById" UUID,
    "waivedAt" TIMESTAMP(3),
    "waiveReason" TEXT,

    CONSTRAINT "FeeFine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeeFine_invoiceId_idx" ON "FeeFine"("invoiceId");

-- CreateIndex
CREATE INDEX "FeeFine_branchId_addedAt_idx" ON "FeeFine"("branchId", "addedAt");

-- CreateIndex
CREATE INDEX "FeeFine_addedById_idx" ON "FeeFine"("addedById");

-- CreateIndex
CREATE INDEX "FeeFine_waivedById_idx" ON "FeeFine"("waivedById");

-- AddForeignKey
ALTER TABLE "FeeFine" ADD CONSTRAINT "FeeFine_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeFine" ADD CONSTRAINT "FeeFine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "FeeInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeFine" ADD CONSTRAINT "FeeFine_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeFine" ADD CONSTRAINT "FeeFine_waivedById_fkey" FOREIGN KEY ("waivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "FeeFine"
  ADD CONSTRAINT "FeeFine_amount_check" CHECK ("amount" > 0),
  ADD CONSTRAINT "FeeFine_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 3 AND 500),
  ADD CONSTRAINT "FeeFine_waive_check" CHECK (
    ("waivedAt" IS NULL AND "waiveReason" IS NULL)
    OR ("waivedAt" IS NOT NULL AND char_length(btrim(coalesce("waiveReason", ''))) BETWEEN 3 AND 500)
  );

CREATE TRIGGER "FeeFine_branch_refs_check" BEFORE INSERT OR UPDATE ON "FeeFine"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('FeeInvoice', 'invoiceId', 'false');

-- A payment other than cash needs a reference (bank slip, cheque or
-- transaction number). A reversed payment has its time and reason.
ALTER TABLE "FeePayment"
  ADD CONSTRAINT "FeePayment_reference_check" CHECK (
    "method" = 'CASH' OR char_length(btrim(coalesce("reference", ''))) BETWEEN 1 AND 100
  ),
  ADD CONSTRAINT "FeePayment_reversal_check" CHECK (
    ("status" = 'REVERSED') = ("reversedAt" IS NOT NULL)
    AND ("status" <> 'REVERSED' OR char_length(btrim(coalesce("reversalReason", ''))) BETWEEN 3 AND 500)
  );

-- A bill's status follows its amounts.
ALTER TABLE "FeeInvoice"
  ADD CONSTRAINT "FeeInvoice_status_amounts_check" CHECK (
    "status" IN ('CANCELLED', 'DRAFT', 'OVERDUE')
    OR ("status" = 'ISSUED' AND "paidTotal" = 0 AND "balance" > 0)
    OR ("status" = 'PARTIALLY_PAID' AND "paidTotal" > 0 AND "balance" > 0)
    OR ("status" = 'PAID' AND "balance" = 0)
  );

-- Money goes only to a live bill, from a completed payment.
CREATE OR REPLACE FUNCTION "assert_fee_allocation_live"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "FeeInvoice" WHERE "id" = NEW."invoiceId" AND "status" = 'CANCELLED') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payment allocation %s: the bill is cancelled', NEW."id");
  END IF;
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM "FeePayment" WHERE "id" = NEW."paymentId" AND "status" = 'COMPLETED'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payment allocation %s: the payment is not completed', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "FeePaymentAllocation_live_check" BEFORE INSERT OR UPDATE ON "FeePaymentAllocation"
FOR EACH ROW EXECUTE FUNCTION "assert_fee_allocation_live"();

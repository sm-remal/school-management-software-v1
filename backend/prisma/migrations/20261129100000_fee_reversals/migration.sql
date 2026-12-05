-- Reversing and refunding a payment (Phase 8 step 5). See docs/FEES.md.
-- A reversal cancels a wrong entry (the money never changed hands); a refund
-- gives the money back. Both take the whole receipt, keep the payment and its
-- allocations on record, and give the money back to the bills' balances.

-- AlterTable
ALTER TABLE "FeePayment" ADD COLUMN     "refundMethod" "PaymentMethod",
ADD COLUMN     "refundReference" TEXT,
ADD COLUMN     "refundedAt" TIMESTAMP(3);

-- A reversed or refunded payment has its time and reason. A refund also has
-- how and when the money went back, and a reference for anything but cash.
ALTER TABLE "FeePayment" DROP CONSTRAINT "FeePayment_reversal_check";
ALTER TABLE "FeePayment"
  ADD CONSTRAINT "FeePayment_reversal_check" CHECK (
    ("status" IN ('REVERSED', 'REFUNDED')) = ("reversedAt" IS NOT NULL)
    AND (
      "status" NOT IN ('REVERSED', 'REFUNDED')
      OR char_length(btrim(coalesce("reversalReason", ''))) BETWEEN 3 AND 500
    )
  ),
  ADD CONSTRAINT "FeePayment_refund_check" CHECK (
    ("status" = 'REFUNDED') = ("refundMethod" IS NOT NULL)
    AND ("status" = 'REFUNDED') = ("refundedAt" IS NOT NULL)
    AND ("status" = 'REFUNDED' OR "refundReference" IS NULL)
    AND (
      "refundMethod" IS NULL
      OR "refundMethod" = 'CASH'
      OR char_length(btrim(coalesce("refundReference", ''))) BETWEEN 1 AND 100
    )
  );

-- A payment's money facts never change. A completed payment can only become
-- reversed or refunded, and a reversed or refunded payment never changes again.
CREATE OR REPLACE FUNCTION "assert_fee_payment_immutable"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."status" IN ('REVERSED', 'REFUNDED') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payment %s is %s and cannot change', OLD."receiptNo", lower(OLD."status"::text));
  END IF;
  IF NEW."branchId" IS DISTINCT FROM OLD."branchId"
    OR NEW."studentId" IS DISTINCT FROM OLD."studentId"
    OR NEW."receiptNo" IS DISTINCT FROM OLD."receiptNo"
    OR NEW."amount" IS DISTINCT FROM OLD."amount"
    OR NEW."method" IS DISTINCT FROM OLD."method"
    OR NEW."reference" IS DISTINCT FROM OLD."reference"
    OR NEW."paidAt" IS DISTINCT FROM OLD."paidAt" THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payment %s: the amount, student, method and date cannot change', OLD."receiptNo");
  END IF;
  IF OLD."status" = 'COMPLETED' AND NEW."status" NOT IN ('COMPLETED', 'REVERSED', 'REFUNDED') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payment %s: a completed payment can only be reversed or refunded', OLD."receiptNo");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "FeePayment_immutable_check" BEFORE UPDATE ON "FeePayment"
FOR EACH ROW EXECUTE FUNCTION "assert_fee_payment_immutable"();

-- Allocation rows are history: they are never moved to another payment, bill
-- or amount. (The application never deletes them either; a delete is left
-- possible so test clean-up can remove its own rows.)
CREATE OR REPLACE FUNCTION "assert_fee_allocation_kept"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."paymentId" IS DISTINCT FROM OLD."paymentId"
    OR NEW."invoiceId" IS DISTINCT FROM OLD."invoiceId"
    OR NEW."amount" IS DISTINCT FROM OLD."amount" THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payment allocation %s cannot change', OLD."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "FeePaymentAllocation_kept_check" BEFORE UPDATE ON "FeePaymentAllocation"
FOR EACH ROW EXECUTE FUNCTION "assert_fee_allocation_kept"();

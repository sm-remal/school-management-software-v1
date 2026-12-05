-- AlterEnum
ALTER TYPE "VoucherType" ADD VALUE 'EXPENSE';

-- AlterTable
ALTER TABLE "Voucher" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledById" UUID,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "partyName" TEXT,
ADD COLUMN     "reason" TEXT,
ADD COLUMN     "reference" TEXT;

-- AddForeignKey
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- General accounting, step 9b: vouchers (docs/ACCOUNTING.md#vouchers).

-- Step 9a added these two, but integrity_hardening already had the same rules
-- (OpeningBalance_entry_check, VoucherLine_entry_check).
ALTER TABLE "OpeningBalance" DROP CONSTRAINT "OpeningBalance_amount_check";
ALTER TABLE "VoucherLine" DROP CONSTRAINT "VoucherLine_amount_check";

-- Each state carries its record: posted and reversed vouchers their posting
-- time, a cancelled draft its time and reason, a reversed voucher its reason.
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_workflow_check" CHECK (
  ("status"::text NOT IN ('POSTED', 'REVERSED') OR "postedAt" IS NOT NULL)
  AND ("status"::text <> 'CANCELLED' OR ("cancelledAt" IS NOT NULL AND "reason" IS NOT NULL))
  AND ("status"::text <> 'REVERSED' OR "reason" IS NOT NULL)
);

-- A draft can change, be cancelled, posted or deleted. A posted voucher only
-- becomes REVERSED; cancelled and reversed vouchers never change. Posting
-- needs at least two lines whose totals match the voucher's. Only the user
-- links may be cleared (when a user is deleted).
CREATE OR REPLACE FUNCTION "guard_voucher"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  line_count integer;
  debit_sum numeric;
  credit_sum numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status"::text <> 'DRAFT' THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = format('Voucher %s is %s and cannot be deleted', OLD."voucherNo", OLD."status");
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."status"::text = 'DRAFT' THEN
    IF NEW."status"::text = 'REVERSED' THEN
      RAISE EXCEPTION USING ERRCODE = '23514',
        MESSAGE = format('Voucher %s is a draft and cannot be reversed', OLD."voucherNo");
    END IF;
    IF NEW."status"::text = 'POSTED' THEN
      SELECT count(*), coalesce(sum("debit"), 0), coalesce(sum("credit"), 0)
        INTO line_count, debit_sum, credit_sum
        FROM "VoucherLine" WHERE "voucherId" = NEW."id";
      IF line_count < 2 OR debit_sum <> credit_sum
        OR debit_sum <> NEW."totalDebit" OR credit_sum <> NEW."totalCredit" THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
          MESSAGE = format('Voucher %s: the lines do not balance or do not match the totals', NEW."voucherNo");
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - 'createdById' - 'postedById' - 'cancelledById' - 'status' - 'reason')
     IS DISTINCT FROM (to_jsonb(OLD) - 'createdById' - 'postedById' - 'cancelledById' - 'status' - 'reason')
    OR (NEW."status" IS DISTINCT FROM OLD."status"
        AND NOT (OLD."status"::text = 'POSTED' AND NEW."status"::text = 'REVERSED'))
    OR (NEW."reason" IS DISTINCT FROM OLD."reason" AND NEW."status"::text <> 'REVERSED')
    OR (OLD."status"::text = 'REVERSED' AND NEW."reason" IS DISTINCT FROM OLD."reason") THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Voucher %s is %s; it can only be reversed', OLD."voucherNo", OLD."status");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Voucher_guard" BEFORE UPDATE OR DELETE ON "Voucher"
FOR EACH ROW EXECUTE FUNCTION "guard_voucher"();

-- Lines change only while their voucher is a draft. A line deleted together
-- with its draft voucher finds no voucher and passes.
CREATE OR REPLACE FUNCTION "guard_voucher_line"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  voucher_status text;
  target uuid;
BEGIN
  target := CASE WHEN TG_OP = 'DELETE' THEN OLD."voucherId" ELSE NEW."voucherId" END;
  SELECT "status"::text INTO voucher_status FROM "Voucher" WHERE "id" = target;
  IF voucher_status IS NOT NULL AND voucher_status <> 'DRAFT' THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('The lines of a %s voucher cannot change', voucher_status);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW."voucherId" IS DISTINCT FROM OLD."voucherId" THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'A voucher line cannot move to another voucher';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER "VoucherLine_guard" BEFORE INSERT OR UPDATE OR DELETE ON "VoucherLine"
FOR EACH ROW EXECUTE FUNCTION "guard_voucher_line"();

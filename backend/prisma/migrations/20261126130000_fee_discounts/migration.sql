-- Fee discounts and scholarships (Phase 8 step 2). See docs/FEES.md.
-- Client decision (2026-11-25): a percentage or a fixed amount, approved by
-- the branch admin with a reason that is kept on record. StudentFeePolicy was
-- never used (no rows), so its columns become required here.

-- CreateEnum
CREATE TYPE "FeeDiscountKind" AS ENUM ('DISCOUNT', 'SCHOLARSHIP', 'SIBLING', 'OTHER');

-- CreateEnum
CREATE TYPE "FeeDiscountStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- DropForeignKey
ALTER TABLE "StudentFeePolicy" DROP CONSTRAINT "StudentFeePolicy_approvedById_fkey";

-- AlterTable
ALTER TABLE "StudentFeePolicy" DROP COLUMN "approvedById",
ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "decidedById" UUID,
ADD COLUMN     "decisionNote" TEXT,
ADD COLUMN     "endReason" TEXT,
ADD COLUMN     "endedAt" TIMESTAMP(3),
ADD COLUMN     "endedById" UUID,
ADD COLUMN     "kind" "FeeDiscountKind" NOT NULL DEFAULT 'DISCOUNT',
ADD COLUMN     "requestedById" UUID,
ADD COLUMN     "status" "FeeDiscountStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "concessionType" SET NOT NULL,
ALTER COLUMN "concessionValue" SET NOT NULL,
ALTER COLUMN "validFrom" SET NOT NULL,
ALTER COLUMN "reason" SET NOT NULL;

-- CreateIndex
CREATE INDEX "StudentFeePolicy_branchId_status_idx" ON "StudentFeePolicy"("branchId", "status");

-- CreateIndex
CREATE INDEX "StudentFeePolicy_studentId_idx" ON "StudentFeePolicy"("studentId");

-- CreateIndex
CREATE INDEX "StudentFeePolicy_requestedById_idx" ON "StudentFeePolicy"("requestedById");

-- CreateIndex
CREATE INDEX "StudentFeePolicy_decidedById_idx" ON "StudentFeePolicy"("decidedById");

-- CreateIndex
CREATE INDEX "StudentFeePolicy_endedById_idx" ON "StudentFeePolicy"("endedById");

-- AddForeignKey
ALTER TABLE "StudentFeePolicy" ADD CONSTRAINT "StudentFeePolicy_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFeePolicy" ADD CONSTRAINT "StudentFeePolicy_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFeePolicy" ADD CONSTRAINT "StudentFeePolicy_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Only percentage and fixed-amount discounts are used (a full waiver is
-- 100%). A fixed amount is for one fee head.
ALTER TABLE "StudentFeePolicy"
  ADD CONSTRAINT "StudentFeePolicy_type_check" CHECK ("concessionType" IN ('PERCENTAGE', 'FIXED_AMOUNT')),
  ADD CONSTRAINT "StudentFeePolicy_positive_check" CHECK ("concessionValue" > 0),
  ADD CONSTRAINT "StudentFeePolicy_fixed_head_check" CHECK ("concessionType" <> 'FIXED_AMOUNT' OR "feeCategoryId" IS NOT NULL),
  ADD CONSTRAINT "StudentFeePolicy_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 3 AND 500),
  ADD CONSTRAINT "StudentFeePolicy_decision_check" CHECK (
    ("status" = 'PENDING' AND "decidedAt" IS NULL)
    OR ("status" IN ('APPROVED', 'REJECTED', 'CANCELLED') AND "decidedAt" IS NOT NULL)
  ),
  ADD CONSTRAINT "StudentFeePolicy_note_check" CHECK (
    "status" NOT IN ('REJECTED', 'CANCELLED')
    OR char_length(btrim(coalesce("decisionNote", ''))) BETWEEN 3 AND 500
  ),
  ADD CONSTRAINT "StudentFeePolicy_end_check" CHECK (
    "endedAt" IS NULL
    OR ("status" = 'APPROVED' AND "validTo" IS NOT NULL
        AND char_length(btrim(coalesce("endReason", ''))) BETWEEN 3 AND 500)
  );

-- A student may have only one live (pending or approved) discount for a fee
-- head at a time. A discount for every head overlaps any other. The student
-- lock makes two requests at the same moment wait for each other.
CREATE OR REPLACE FUNCTION "assert_fee_discount_no_overlap"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."status" NOT IN ('PENDING', 'APPROVED') THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('fee-discount:' || NEW."studentId"::text));
  IF EXISTS (
    SELECT 1 FROM "StudentFeePolicy" other
    WHERE other."studentId" = NEW."studentId"
      AND other."id" <> NEW."id"
      AND other."status" IN ('PENDING', 'APPROVED')
      AND (other."feeCategoryId" IS NULL OR NEW."feeCategoryId" IS NULL
           OR other."feeCategoryId" = NEW."feeCategoryId")
      AND daterange(other."validFrom", other."validTo", '[]')
          && daterange(NEW."validFrom", NEW."validTo", '[]')
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23P01',
      MESSAGE = format('Fee discount %s overlaps another live discount of the student', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentFeePolicy_no_overlap_check" BEFORE INSERT OR UPDATE ON "StudentFeePolicy"
FOR EACH ROW EXECUTE FUNCTION "assert_fee_discount_no_overlap"();

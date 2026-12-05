-- Monthly and one-time bills (Phase 8 step 3). See docs/FEES.md.
-- Client decisions (2026-11-25): monthly fees are due on the 10th; fees come
-- from the fee list less approved discounts. A student has one live monthly
-- bill per month and one live one-time bill per title.

-- CreateEnum
CREATE TYPE "FeeInvoiceKind" AS ENUM ('MONTHLY', 'ONE_TIME');

-- AlterTable
ALTER TABLE "FeeInvoice" ADD COLUMN     "billingMonth" DATE,
ADD COLUMN     "classId" UUID,
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "kind" "FeeInvoiceKind" NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "sectionId" UUID,
ADD COLUMN     "title" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "FeeInvoiceItem" ADD COLUMN     "discountId" UUID;

-- CreateIndex
CREATE INDEX "FeeInvoice_branchId_billingMonth_classId_idx" ON "FeeInvoice"("branchId", "billingMonth", "classId");

-- CreateIndex
CREATE INDEX "FeeInvoice_classId_idx" ON "FeeInvoice"("classId");

-- CreateIndex
CREATE INDEX "FeeInvoice_sectionId_idx" ON "FeeInvoice"("sectionId");

-- CreateIndex
CREATE INDEX "FeeInvoice_academicYearId_idx" ON "FeeInvoice"("academicYearId");

-- CreateIndex
CREATE INDEX "FeeInvoice_createdById_idx" ON "FeeInvoice"("createdById");

-- CreateIndex
CREATE INDEX "FeeInvoiceItem_discountId_idx" ON "FeeInvoiceItem"("discountId");

-- AddForeignKey
ALTER TABLE "FeeInvoice" ADD CONSTRAINT "FeeInvoice_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeInvoice" ADD CONSTRAINT "FeeInvoice_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeInvoice" ADD CONSTRAINT "FeeInvoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeInvoiceItem" ADD CONSTRAINT "FeeInvoiceItem_discountId_fkey" FOREIGN KEY ("discountId") REFERENCES "StudentFeePolicy"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "FeeInvoice"
  ADD CONSTRAINT "FeeInvoice_kind_check" CHECK (
    ("kind" = 'MONTHLY' AND "billingMonth" IS NOT NULL AND EXTRACT(DAY FROM "billingMonth") = 1)
    OR ("kind" = 'ONE_TIME' AND "billingMonth" IS NULL)
  ),
  ADD CONSTRAINT "FeeInvoice_title_check" CHECK (char_length(btrim("title")) BETWEEN 1 AND 120),
  ADD CONSTRAINT "FeeInvoice_cancel_check" CHECK (
    ("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL)
    AND ("status" <> 'CANCELLED' OR char_length(btrim(coalesce("cancelReason", ''))) BETWEEN 3 AND 500)
  );

-- One live (not cancelled) bill per student and month, and per student and
-- one-time title.
CREATE UNIQUE INDEX "FeeInvoice_monthly_live_key" ON "FeeInvoice"("studentId", "billingMonth")
WHERE "kind" = 'MONTHLY' AND "status" <> 'CANCELLED';

CREATE UNIQUE INDEX "FeeInvoice_one_time_live_key" ON "FeeInvoice"("studentId", lower(btrim("title")))
WHERE "kind" = 'ONE_TIME' AND "status" <> 'CANCELLED';

-- The class and section belong to the bill's branch.
CREATE TRIGGER "FeeInvoice_class_refs_check" BEFORE INSERT OR UPDATE ON "FeeInvoice"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Class', 'classId', 'false', 'Section', 'sectionId', 'false');

-- A line's discount is one of the same student's discounts.
CREATE OR REPLACE FUNCTION "assert_invoice_item_discount"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."discountId" IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM "StudentFeePolicy" d
    JOIN "FeeInvoice" i ON i."id" = NEW."invoiceId"
    WHERE d."id" = NEW."discountId" AND d."studentId" = i."studentId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Bill line %s: the discount belongs to another student', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "FeeInvoiceItem_discount_check" BEFORE INSERT OR UPDATE ON "FeeInvoiceItem"
FOR EACH ROW EXECUTE FUNCTION "assert_invoice_item_discount"();

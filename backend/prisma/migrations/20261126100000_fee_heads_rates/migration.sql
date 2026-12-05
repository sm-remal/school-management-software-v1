-- Fee heads and the fee list (Phase 8 step 1). See docs/FEES.md.
-- Client decision (2026-11-25): fee rates depend on the class only and are the
-- same in every branch. Fee heads are organization-wide, and each rate is
-- keyed by the class name, with the date it applies from. FeeStructure was
-- never used (no rows) and is replaced by FeeRate.

-- CreateEnum
CREATE TYPE "FeeFrequency" AS ENUM ('MONTHLY', 'ONE_TIME');

-- DropForeignKey
ALTER TABLE "FeeStructure" DROP CONSTRAINT "FeeStructure_academicYearId_fkey";

-- DropForeignKey
ALTER TABLE "FeeStructure" DROP CONSTRAINT "FeeStructure_branchId_fkey";

-- DropForeignKey
ALTER TABLE "FeeStructure" DROP CONSTRAINT "FeeStructure_classId_fkey";

-- DropForeignKey
ALTER TABLE "FeeStructure" DROP CONSTRAINT "FeeStructure_feeCategoryId_fkey";

-- AlterTable
ALTER TABLE "FeeCategory" DROP COLUMN "isRecurring",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "displayOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "frequency" "FeeFrequency" NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- DropTable
DROP TABLE "FeeStructure";

-- CreateTable
CREATE TABLE "FeeRate" (
    "id" UUID NOT NULL,
    "feeCategoryId" UUID NOT NULL,
    "classKey" TEXT NOT NULL,
    "className" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeRate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeeRate_classKey_idx" ON "FeeRate"("classKey");

-- CreateIndex
CREATE INDEX "FeeRate_createdById_idx" ON "FeeRate"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "FeeRate_feeCategoryId_classKey_effectiveFrom_key" ON "FeeRate"("feeCategoryId", "classKey", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "FeeRate" ADD CONSTRAINT "FeeRate_feeCategoryId_fkey" FOREIGN KEY ("feeCategoryId") REFERENCES "FeeCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeRate" ADD CONSTRAINT "FeeRate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "FeeCategory"
  ADD CONSTRAINT "FeeCategory_code_check" CHECK ("code" ~ '^[A-Z0-9_]{2,20}$'),
  ADD CONSTRAINT "FeeCategory_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 100);

ALTER TABLE "FeeRate"
  ADD CONSTRAINT "FeeRate_amount_check" CHECK ("amount" >= 0),
  ADD CONSTRAINT "FeeRate_className_check" CHECK (char_length(btrim("className")) BETWEEN 1 AND 100),
  ADD CONSTRAINT "FeeRate_classKey_check" CHECK (
    "classKey" = lower(regexp_replace(btrim("className"), '\s+', ' ', 'g'))
  );

-- The fee list uses organization-wide heads only.
CREATE OR REPLACE FUNCTION "assert_fee_rate_head_global"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "FeeCategory" WHERE "id" = NEW."feeCategoryId" AND "branchId" IS NOT NULL
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Fee rate %s: the fee head must be organization-wide', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "FeeRate_head_global_check" BEFORE INSERT OR UPDATE ON "FeeRate"
FOR EACH ROW EXECUTE FUNCTION "assert_fee_rate_head_global"();

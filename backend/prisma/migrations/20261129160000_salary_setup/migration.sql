-- Salary components and pay scales (Phase 10 step 1). See docs/PAYROLL.md.
-- Client decision 19 (2026-11-25): salaries are built from components per post
-- or employee, and changes carry a date. Components and pay scales are
-- organization-wide (branchId NULL), like fee heads. A pay scale value applies
-- from its date until the next one. The tables had no rows.

-- CreateEnum
CREATE TYPE "SalaryCalculation" AS ENUM ('FIXED', 'PERCENT_OF_BASIC');

-- DropIndex
DROP INDEX "SalaryStructureItem_structureId_componentId_key";

-- AlterTable
ALTER TABLE "SalaryComponent" ADD COLUMN     "calculation" "SalaryCalculation" NOT NULL DEFAULT 'FIXED',
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "displayOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "branchId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SalaryStructure" DROP COLUMN "effectiveFrom",
DROP COLUMN "effectiveTo",
DROP COLUMN "isActive",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ALTER COLUMN "branchId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SalaryStructureItem" DROP COLUMN "amount",
DROP COLUMN "calculationRule",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "effectiveFrom" DATE NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "value" DECIMAL(12,2) NOT NULL;

-- CreateIndex
CREATE INDEX "SalaryStructureItem_createdById_idx" ON "SalaryStructureItem"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryStructureItem_structureId_componentId_effectiveFrom_key" ON "SalaryStructureItem"("structureId", "componentId", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "SalaryStructureItem" ADD CONSTRAINT "SalaryStructureItem_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Organization-wide rows have branchId NULL, which the plain unique indexes
-- do not cover.
CREATE UNIQUE INDEX "SalaryComponent_global_code_key"
ON "SalaryComponent" ("code")
WHERE "branchId" IS NULL;

CREATE UNIQUE INDEX "SalaryStructure_global_name_key"
ON "SalaryStructure" (lower(btrim("name")))
WHERE "branchId" IS NULL;

ALTER TABLE "SalaryComponent"
  ADD CONSTRAINT "SalaryComponent_code_check" CHECK ("code" ~ '^[A-Z0-9_]{2,20}$'),
  ADD CONSTRAINT "SalaryComponent_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 100),
  ADD CONSTRAINT "SalaryComponent_displayOrder_check" CHECK ("displayOrder" BETWEEN 0 AND 999),
  -- PF is taken from the salary, so it is a deduction.
  ADD CONSTRAINT "SalaryComponent_pf_check" CHECK (NOT "isProvidentFund" OR NOT "isAddition"),
  -- The basic salary: an organization-wide, active, fixed addition.
  ADD CONSTRAINT "SalaryComponent_basic_check" CHECK (
    "code" <> 'BASIC' OR (
      "branchId" IS NULL AND "isAddition" AND NOT "isProvidentFund"
      AND "calculation" = 'FIXED' AND "status" = 'ACTIVE'
    )
  );

ALTER TABLE "SalaryStructure"
  ADD CONSTRAINT "SalaryStructure_name_check" CHECK (char_length(btrim("name")) BETWEEN 1 AND 100),
  ADD CONSTRAINT "SalaryStructure_description_check" CHECK (
    "description" IS NULL OR char_length("description") <= 500
  );

ALTER TABLE "SalaryStructureItem"
  ADD CONSTRAINT "SalaryStructureItem_value_check" CHECK ("value" >= 0 AND "value" <= 1000000);

-- A pay scale value: both the scale and the component are organization-wide,
-- and a percent of basic is at most 100.
CREATE OR REPLACE FUNCTION "assert_salary_structure_item_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  component_branch UUID;
  component_calculation "SalaryCalculation";
BEGIN
  SELECT "branchId", "calculation" INTO component_branch, component_calculation
  FROM "SalaryComponent" WHERE "id" = NEW."componentId";
  IF component_branch IS NOT NULL OR EXISTS (
    SELECT 1 FROM "SalaryStructure" WHERE "id" = NEW."structureId" AND "branchId" IS NOT NULL
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary value %s: the pay scale and component must be organization-wide', NEW."id");
  END IF;
  IF component_calculation = 'PERCENT_OF_BASIC' AND NEW."value" > 100 THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary value %s: a percent of basic cannot be more than 100', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryStructureItem_fits_check" BEFORE INSERT OR UPDATE ON "SalaryStructureItem"
FOR EACH ROW EXECUTE FUNCTION "assert_salary_structure_item_fits"();

-- A component's kind cannot change once a pay scale has values for it (the
-- values would change meaning), and the basic salary cannot be deleted.
CREATE OR REPLACE FUNCTION "guard_salary_component"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."code" = 'BASIC' AND OLD."branchId" IS NULL THEN
      RAISE EXCEPTION USING
        ERRCODE = '23514',
        MESSAGE = 'The basic salary component cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF (NEW."isAddition" IS DISTINCT FROM OLD."isAddition"
      OR NEW."calculation" IS DISTINCT FROM OLD."calculation"
      OR NEW."code" IS DISTINCT FROM OLD."code"
      OR NEW."branchId" IS DISTINCT FROM OLD."branchId")
    AND EXISTS (SELECT 1 FROM "SalaryStructureItem" WHERE "componentId" = OLD."id") THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary component %s has pay scale values; its kind cannot change', OLD."code");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryComponent_guard" BEFORE UPDATE OR DELETE ON "SalaryComponent"
FOR EACH ROW EXECUTE FUNCTION "guard_salary_component"();

-- The basic salary. Absence deductions (step 4) are a share of it.
INSERT INTO "SalaryComponent"
  ("id", "branchId", "name", "code", "isAddition", "isProvidentFund", "calculation", "displayOrder", "status", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), NULL, 'Basic salary', 'BASIC', true, false, 'FIXED', 0, 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);


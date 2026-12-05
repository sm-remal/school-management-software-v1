-- Employee pay scales (Phase 10 step 2). See docs/PAYROLL.md.
-- An assignment gives an employee a pay scale from a date, until the next one
-- (effectiveTo is dropped; the next assignment ends it). Its items are the
-- employee's own values, which replace the pay scale's values. The table had no rows.

-- DropIndex
DROP INDEX "SalaryAssignment_employeeId_effectiveFrom_idx";

-- AlterTable
ALTER TABLE "SalaryAssignment" DROP COLUMN "effectiveTo",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- CreateTable
CREATE TABLE "SalaryAssignmentItem" (
    "id" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "componentId" UUID NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "SalaryAssignmentItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SalaryAssignmentItem_componentId_idx" ON "SalaryAssignmentItem"("componentId");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAssignmentItem_assignmentId_componentId_key" ON "SalaryAssignmentItem"("assignmentId", "componentId");

-- CreateIndex
CREATE INDEX "SalaryAssignment_createdById_idx" ON "SalaryAssignment"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAssignment_employeeId_effectiveFrom_key" ON "SalaryAssignment"("employeeId", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "SalaryAssignment" ADD CONSTRAINT "SalaryAssignment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAssignmentItem" ADD CONSTRAINT "SalaryAssignmentItem_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "SalaryAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAssignmentItem" ADD CONSTRAINT "SalaryAssignmentItem_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "SalaryComponent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "SalaryAssignment"
  ADD CONSTRAINT "SalaryAssignment_note_check" CHECK ("note" IS NULL OR char_length("note") <= 300);

ALTER TABLE "SalaryAssignmentItem"
  ADD CONSTRAINT "SalaryAssignmentItem_value_check" CHECK ("value" >= 0 AND "value" <= 1000000);

-- An assignment: an organization-wide pay scale, from the employee's joining
-- date or later.
CREATE OR REPLACE FUNCTION "assert_salary_assignment_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  joined DATE;
BEGIN
  IF EXISTS (
    SELECT 1 FROM "SalaryStructure" WHERE "id" = NEW."structureId" AND "branchId" IS NOT NULL
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary assignment %s: the pay scale must be organization-wide', NEW."id");
  END IF;
  SELECT "joiningDate" INTO joined FROM "Employee" WHERE "id" = NEW."employeeId";
  IF joined IS NOT NULL AND NEW."effectiveFrom" < joined THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary assignment %s: it cannot start before the employee joined', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryAssignment_fits_check" BEFORE INSERT OR UPDATE ON "SalaryAssignment"
FOR EACH ROW EXECUTE FUNCTION "assert_salary_assignment_fits"();

-- An employee's own value: an organization-wide component, and a percent of
-- basic is at most 100.
CREATE OR REPLACE FUNCTION "assert_salary_assignment_item_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  component_branch UUID;
  component_calculation "SalaryCalculation";
BEGIN
  SELECT "branchId", "calculation" INTO component_branch, component_calculation
  FROM "SalaryComponent" WHERE "id" = NEW."componentId";
  IF component_branch IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary assignment value %s: the component must be organization-wide', NEW."id");
  END IF;
  IF component_calculation = 'PERCENT_OF_BASIC' AND NEW."value" > 100 THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary assignment value %s: a percent of basic cannot be more than 100', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryAssignmentItem_fits_check" BEFORE INSERT OR UPDATE ON "SalaryAssignmentItem"
FOR EACH ROW EXECUTE FUNCTION "assert_salary_assignment_item_fits"();

-- A component's kind also stays fixed once an employee has an own value for
-- it (replaces the step 1 function).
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
    AND (
      EXISTS (SELECT 1 FROM "SalaryStructureItem" WHERE "componentId" = OLD."id")
      OR EXISTS (SELECT 1 FROM "SalaryAssignmentItem" WHERE "componentId" = OLD."id")
    ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary component %s has pay scale or employee values; its kind cannot change', OLD."code");
  END IF;
  RETURN NEW;
END;
$$;


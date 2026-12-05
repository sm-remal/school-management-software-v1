-- Monthly payroll calculation (Phase 10 step 4). See docs/PAYROLL.md.
-- Client decision 20 (2026-11-25): an absence outside approved leave deducts
-- basic / 30, 3 late days count as 1 absence, and advances are deducted in
-- instalments. A run is one branch and month; its items are snapshots. The
-- payroll tables had no rows.

-- CreateEnum
CREATE TYPE "PayrollLineType" AS ENUM ('COMPONENT', 'ABSENCE', 'ADVANCE');

-- AlterTable
ALTER TABLE "PayrollItemComponent" ADD COLUMN     "advanceInstalmentId" UUID,
ADD COLUMN     "lineType" "PayrollLineType" NOT NULL DEFAULT 'COMPONENT';

-- AlterTable
ALTER TABLE "PayrollRun" ADD COLUMN     "calculatedById" UUID,
ADD COLUMN     "employeeCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "warningCount" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "PayrollItemComponent_advanceInstalmentId_key" ON "PayrollItemComponent"("advanceInstalmentId");

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_calculatedById_fkey" FOREIGN KEY ("calculatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollItemComponent" ADD CONSTRAINT "PayrollItemComponent_advanceInstalmentId_fkey" FOREIGN KEY ("advanceInstalmentId") REFERENCES "SalaryAdvanceInstalment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Replaces the integrity-hardening checks (20261104120000) with stricter ones:
-- net = gross - deductions.
ALTER TABLE "PayrollRun"
  DROP CONSTRAINT "PayrollRun_amounts_check",
  ADD CONSTRAINT "PayrollRun_totals_check" CHECK (
    "totalGross" >= 0 AND "totalDeduction" >= 0 AND "totalNet" >= 0
    AND "totalNet" = "totalGross" - "totalDeduction"
  ),
  ADD CONSTRAINT "PayrollRun_counts_check" CHECK ("employeeCount" >= 0 AND "warningCount" >= 0);

ALTER TABLE "PayrollItem"
  DROP CONSTRAINT "PayrollItem_amounts_check",
  ADD CONSTRAINT "PayrollItem_amounts_check" CHECK (
    "basicSalary" >= 0 AND "grossSalary" >= 0 AND "totalDeduction" >= 0 AND "netSalary" >= 0
    AND "netSalary" = "grossSalary" - "totalDeduction"
  );

ALTER TABLE "PayrollItemComponent"
  ADD CONSTRAINT "PayrollItemComponent_amount_check" CHECK ("amount" >= 0),
  -- A component line names its component; absence and advance lines are
  -- deductions, and an advance line names its instalment.
  ADD CONSTRAINT "PayrollItemComponent_line_check" CHECK (
    ("lineType" = 'COMPONENT' AND "componentId" IS NOT NULL AND "advanceInstalmentId" IS NULL)
    OR ("lineType" = 'ABSENCE' AND "componentId" IS NULL AND "advanceInstalmentId" IS NULL AND NOT "isAddition")
    OR ("lineType" = 'ADVANCE' AND "componentId" IS NULL AND "advanceInstalmentId" IS NOT NULL AND NOT "isAddition")
  );

-- An item's gross and deductions are the sum of its lines, and a run's totals
-- the sum of its items; checked when the transaction commits, so a run and its
-- items can be written together.
CREATE OR REPLACE FUNCTION "assert_payroll_item_total"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target UUID;
  item RECORD;
  additions NUMERIC;
  deductions NUMERIC;
BEGIN
  IF TG_TABLE_NAME = 'PayrollItem' THEN
    target := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    target := OLD."payrollItemId";
  ELSE
    target := NEW."payrollItemId";
  END IF;
  SELECT "grossSalary", "totalDeduction" INTO item FROM "PayrollItem" WHERE "id" = target;
  IF NOT FOUND THEN
    RETURN NULL; -- the item itself was deleted
  END IF;
  SELECT
    coalesce(sum("amount") FILTER (WHERE "isAddition"), 0),
    coalesce(sum("amount") FILTER (WHERE NOT "isAddition"), 0)
  INTO additions, deductions
  FROM "PayrollItemComponent" WHERE "payrollItemId" = target;
  IF additions <> item."grossSalary" OR deductions <> item."totalDeduction" THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payroll item %s: the lines add up to %s / %s, not %s / %s',
        target, additions, deductions, item."grossSalary", item."totalDeduction");
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "PayrollItem_total_check"
AFTER INSERT OR UPDATE OF "grossSalary", "totalDeduction" ON "PayrollItem"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_item_total"();

CREATE CONSTRAINT TRIGGER "PayrollItemComponent_total_check"
AFTER INSERT OR UPDATE OR DELETE ON "PayrollItemComponent"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_item_total"();

CREATE OR REPLACE FUNCTION "assert_payroll_run_total"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target UUID;
  run RECORD;
  gross NUMERIC;
  deduction NUMERIC;
  employees INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'PayrollRun' THEN
    target := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    target := OLD."payrollRunId";
  ELSE
    target := NEW."payrollRunId";
  END IF;
  SELECT "totalGross", "totalDeduction", "employeeCount" INTO run FROM "PayrollRun" WHERE "id" = target;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(sum("grossSalary"), 0), coalesce(sum("totalDeduction"), 0), count(*)
  INTO gross, deduction, employees
  FROM "PayrollItem" WHERE "payrollRunId" = target;
  IF gross <> run."totalGross" OR deduction <> run."totalDeduction" OR employees <> run."employeeCount" THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payroll run %s: the items do not add up to the run totals', target);
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "PayrollRun_total_check"
AFTER INSERT OR UPDATE OF "totalGross", "totalDeduction", "employeeCount" ON "PayrollRun"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_run_total"();

CREATE CONSTRAINT TRIGGER "PayrollItem_run_total_check"
AFTER INSERT OR UPDATE OR DELETE ON "PayrollItem"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_run_total"();

-- An advance line's instalment is the item employee's, in the run's month and
-- for the same amount. (The run, branch and employee of an item are already
-- matched by "PayrollItem_branch_refs_check", 20261104120000.)
CREATE OR REPLACE FUNCTION "assert_payroll_line_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."advanceInstalmentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM "PayrollItem" i
    JOIN "PayrollRun" r ON r."id" = i."payrollRunId"
    JOIN "SalaryAdvanceInstalment" s ON s."id" = NEW."advanceInstalmentId"
    JOIN "SalaryAdvance" a ON a."id" = s."advanceId"
    WHERE i."id" = NEW."payrollItemId"
      AND a."employeeId" = i."employeeId"
      AND s."month" = make_date(r."periodYear", r."periodMonth", 1)
      AND s."amount" = NEW."amount"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payroll line %s: the instalment is not this employee''s for this month and amount', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "PayrollItemComponent_fits_check" BEFORE INSERT OR UPDATE ON "PayrollItemComponent"
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_line_fits"();

-- Only a DRAFT or CALCULATED run's items can change (step 5 approves and
-- locks).
CREATE OR REPLACE FUNCTION "guard_payroll_run_open"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  run_id UUID;
  run_status "PayrollStatus";
BEGIN
  IF TG_TABLE_NAME = 'PayrollItem' THEN
    IF TG_OP = 'DELETE' THEN
      run_id := OLD."payrollRunId";
    ELSE
      run_id := NEW."payrollRunId";
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT "payrollRunId" INTO run_id FROM "PayrollItem" WHERE "id" = OLD."payrollItemId";
  ELSE
    SELECT "payrollRunId" INTO run_id FROM "PayrollItem" WHERE "id" = NEW."payrollItemId";
  END IF;
  SELECT "status" INTO run_status FROM "PayrollRun" WHERE "id" = run_id;
  IF run_status IS NOT NULL AND run_status NOT IN ('DRAFT', 'CALCULATED') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payroll run %s is %s; its items cannot change', run_id, run_status);
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "PayrollItem_open_check" BEFORE INSERT OR UPDATE OR DELETE ON "PayrollItem"
FOR EACH ROW EXECUTE FUNCTION "guard_payroll_run_open"();

CREATE TRIGGER "PayrollItemComponent_open_check" BEFORE INSERT OR UPDATE OR DELETE ON "PayrollItemComponent"
FOR EACH ROW EXECUTE FUNCTION "guard_payroll_run_open"();


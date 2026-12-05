-- Submitting and approving the monthly payroll (Phase 10 step 5). See
-- docs/PAYROLL.md. Client decision 22 (2026-11-25): the branch admin prepares
-- the payroll and Head Office approves it; after that it is locked. Approval
-- marks the deducted advance instalments DEDUCTED.
-- The new enum value is compared as text below, so this script does not use
-- it as an enum literal right after adding it.

-- AlterEnum
ALTER TYPE "PayrollStatus" ADD VALUE 'SUBMITTED';

-- AlterTable
ALTER TABLE "PayrollRun" ADD COLUMN     "returnReason" TEXT,
ADD COLUMN     "returnedAt" TIMESTAMP(3),
ADD COLUMN     "returnedById" UUID,
ADD COLUMN     "submitNote" TEXT,
ADD COLUMN     "submittedAt" TIMESTAMP(3),
ADD COLUMN     "submittedById" UUID;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_returnedById_fkey" FOREIGN KEY ("returnedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A submitted run has its submit time; an approved (or later) run its
-- approval time; notes and reasons are bounded.
ALTER TABLE "PayrollRun"
  ADD CONSTRAINT "PayrollRun_workflow_check" CHECK (
    ("status"::text <> 'SUBMITTED' OR "submittedAt" IS NOT NULL)
    AND ("status"::text NOT IN ('APPROVED', 'FINALIZED', 'PAID') OR "approvedAt" IS NOT NULL)
    AND ("submitNote" IS NULL OR char_length("submitNote") <= 500)
    AND ("returnReason" IS NULL OR char_length(btrim("returnReason")) BETWEEN 3 AND 500)
  );

-- An approved run's advance lines are all DEDUCTED, and a DEDUCTED instalment
-- is on a line of an approved run; checked when the transaction commits.
CREATE OR REPLACE FUNCTION "assert_payroll_run_deducted"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."status"::text IN ('APPROVED', 'FINALIZED', 'PAID') AND EXISTS (
    SELECT 1
    FROM "PayrollItem" i
    JOIN "PayrollItemComponent" l ON l."payrollItemId" = i."id"
    JOIN "SalaryAdvanceInstalment" s ON s."id" = l."advanceInstalmentId"
    WHERE i."payrollRunId" = NEW."id" AND s."status"::text <> 'DEDUCTED'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payroll run %s is approved but some advance instalments on it are not DEDUCTED', NEW."id");
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "PayrollRun_deducted_check"
AFTER INSERT OR UPDATE OF "status" ON "PayrollRun"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_run_deducted"();

CREATE OR REPLACE FUNCTION "assert_salary_instalment_deducted"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."status"::text = 'DEDUCTED' AND NOT EXISTS (
    SELECT 1
    FROM "PayrollItemComponent" l
    JOIN "PayrollItem" i ON i."id" = l."payrollItemId"
    JOIN "PayrollRun" r ON r."id" = i."payrollRunId"
    WHERE l."advanceInstalmentId" = NEW."id" AND r."status"::text IN ('APPROVED', 'FINALIZED', 'PAID')
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Instalment %s of advance %s is DEDUCTED but no approved payroll deducts it', NEW."instalmentNo", NEW."advanceId");
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "SalaryAdvanceInstalment_deducted_check"
AFTER INSERT OR UPDATE OF "status" ON "SalaryAdvanceInstalment"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_salary_instalment_deducted"();

-- An advance line may now take an overdue instalment (one of an earlier month
-- that was left pending), not only one of the run's month. Replaces the step
-- 4 function.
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
      AND s."month" <= make_date(r."periodYear", r."periodMonth", 1)
      AND s."amount" = NEW."amount"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payroll line %s: the instalment is not this employee''s, due by this month, for this amount', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;


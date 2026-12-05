-- Payslips and salary payments (Phase 10 step 6). See docs/PAYROLL.md.
-- A payment pays one payroll line's whole net, once an approved payroll; a
-- wrong one is REVERSED and kept. One COMPLETED payment per line. The first
-- payment makes the run FINALIZED, and paying everyone makes it PAID. The
-- SalaryPayment table had no rows.

-- DropIndex
DROP INDEX "SalaryPayment_payrollItemId_key";

-- AlterTable
ALTER TABLE "SalaryPayment" ADD COLUMN     "paidOn" DATE,
ADD COLUMN     "reverseReason" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3),
ADD COLUMN     "reversedById" UUID;

-- CreateIndex
CREATE INDEX "SalaryPayment_payrollItemId_idx" ON "SalaryPayment"("payrollItemId");

-- CreateIndex
CREATE INDEX "SalaryPayment_reversedById_idx" ON "SalaryPayment"("reversedById");

-- AddForeignKey
ALTER TABLE "SalaryPayment" ADD CONSTRAINT "SalaryPayment_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One COMPLETED payment per payroll line (reversed ones are kept).
CREATE UNIQUE INDEX "SalaryPayment_one_completed_per_item_key"
ON "SalaryPayment" ("payrollItemId")
WHERE "status" = 'COMPLETED';

ALTER TABLE "SalaryPayment"
  ADD CONSTRAINT "SalaryPayment_state_check" CHECK (
    ("status" <> 'COMPLETED' OR ("paidOn" IS NOT NULL AND "paidAt" IS NOT NULL))
    AND ("status" <> 'REVERSED' OR (
      "reversedAt" IS NOT NULL AND char_length(btrim(coalesce("reverseReason", ''))) BETWEEN 3 AND 500
    ))
    AND ("reference" IS NULL OR char_length("reference") <= 100)
  );

-- A payment pays its line's whole net, of an approved (or later) payroll.
CREATE OR REPLACE FUNCTION "assert_salary_payment_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  net NUMERIC;
  run_status TEXT;
BEGIN
  SELECT i."netSalary", r."status"::text INTO net, run_status
  FROM "PayrollItem" i JOIN "PayrollRun" r ON r."id" = i."payrollRunId"
  WHERE i."id" = NEW."payrollItemId";
  IF NEW."amount" <> net THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary payment %s: the amount %s is not the net salary %s', NEW."id", NEW."amount", net);
  END IF;
  IF TG_OP = 'INSERT' AND run_status NOT IN ('APPROVED', 'FINALIZED', 'PAID') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary payment %s: the payroll is %s, not approved', NEW."id", run_status);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryPayment_fits_check" BEFORE INSERT OR UPDATE ON "SalaryPayment"
FOR EACH ROW EXECUTE FUNCTION "assert_salary_payment_fits"();

-- A payment only ever goes from COMPLETED to REVERSED; nothing else changes,
-- and a payment is never deleted.
CREATE OR REPLACE FUNCTION "guard_salary_payment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary payment %s cannot be deleted; reverse it instead', OLD."id");
  END IF;
  IF OLD."status" = 'REVERSED'
    OR NEW."payrollItemId" IS DISTINCT FROM OLD."payrollItemId"
    OR NEW."amount" IS DISTINCT FROM OLD."amount"
    OR NEW."method" IS DISTINCT FROM OLD."method"
    OR NEW."paidOn" IS DISTINCT FROM OLD."paidOn"
    OR NEW."branchId" IS DISTINCT FROM OLD."branchId"
    OR (NEW."status" IS DISTINCT FROM OLD."status" AND NEW."status" <> 'REVERSED') THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary payment %s can only be reversed', OLD."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryPayment_guard" BEFORE UPDATE OR DELETE ON "SalaryPayment"
FOR EACH ROW EXECUTE FUNCTION "guard_salary_payment"();

-- A FINALIZED or PAID run has its finalize time.
ALTER TABLE "PayrollRun"
  ADD CONSTRAINT "PayrollRun_finalized_check" CHECK (
    "status"::text NOT IN ('FINALIZED', 'PAID') OR "finalizedAt" IS NOT NULL
  );

-- A PAID run has a COMPLETED payment on every line with a net above 0;
-- checked when the transaction commits.
CREATE OR REPLACE FUNCTION "assert_payroll_run_paid"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target UUID;
BEGIN
  IF TG_TABLE_NAME = 'PayrollRun' THEN
    target := NEW."id";
  ELSE
    SELECT "payrollRunId" INTO target FROM "PayrollItem" WHERE "id" = NEW."payrollItemId";
  END IF;
  IF EXISTS (SELECT 1 FROM "PayrollRun" WHERE "id" = target AND "status"::text = 'PAID')
    AND EXISTS (
      SELECT 1 FROM "PayrollItem" i
      WHERE i."payrollRunId" = target AND i."netSalary" > 0
        AND NOT EXISTS (
          SELECT 1 FROM "SalaryPayment" p WHERE p."payrollItemId" = i."id" AND p."status" = 'COMPLETED'
        )
    ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Payroll run %s is PAID but some salaries are not paid', target);
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "PayrollRun_paid_check"
AFTER INSERT OR UPDATE OF "status" ON "PayrollRun"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_run_paid"();

CREATE CONSTRAINT TRIGGER "SalaryPayment_run_paid_check"
AFTER INSERT OR UPDATE ON "SalaryPayment"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_payroll_run_paid"();


-- Salary advances (Phase 10 step 3). See docs/PAYROLL.md.
-- Client decision 20 (2026-11-25): advances are deducted in instalments. An
-- advance is paid back by monthly instalments (deducted by the payroll in
-- step 4) or all at once. One ACTIVE advance per employee.

-- CreateEnum
CREATE TYPE "SalaryAdvanceStatus" AS ENUM ('ACTIVE', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SalaryAdvanceInstalmentStatus" AS ENUM ('PENDING', 'DEDUCTED', 'REPAID');

-- CreateTable
CREATE TABLE "SalaryAdvance" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "advanceNo" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "givenOn" DATE NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" TEXT,
    "reason" TEXT NOT NULL,
    "status" "SalaryAdvanceStatus" NOT NULL DEFAULT 'ACTIVE',
    "repaidOn" DATE,
    "repaidAmount" DECIMAL(12,2),
    "repaidMethod" "PaymentMethod",
    "repaidReference" TEXT,
    "repaidById" UUID,
    "repaidAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "cancelledById" UUID,
    "cancelledAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryAdvance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryAdvanceInstalment" (
    "id" UUID NOT NULL,
    "advanceId" UUID NOT NULL,
    "instalmentNo" INTEGER NOT NULL,
    "month" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "SalaryAdvanceInstalmentStatus" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "SalaryAdvanceInstalment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SalaryAdvance_employeeId_idx" ON "SalaryAdvance"("employeeId");

-- CreateIndex
CREATE INDEX "SalaryAdvance_createdById_idx" ON "SalaryAdvance"("createdById");

-- CreateIndex
CREATE INDEX "SalaryAdvance_repaidById_idx" ON "SalaryAdvance"("repaidById");

-- CreateIndex
CREATE INDEX "SalaryAdvance_cancelledById_idx" ON "SalaryAdvance"("cancelledById");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAdvance_branchId_advanceNo_key" ON "SalaryAdvance"("branchId", "advanceNo");

-- CreateIndex
CREATE INDEX "SalaryAdvanceInstalment_month_idx" ON "SalaryAdvanceInstalment"("month");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAdvanceInstalment_advanceId_instalmentNo_key" ON "SalaryAdvanceInstalment"("advanceId", "instalmentNo");

-- CreateIndex
CREATE UNIQUE INDEX "SalaryAdvanceInstalment_advanceId_month_key" ON "SalaryAdvanceInstalment"("advanceId", "month");

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_repaidById_fkey" FOREIGN KEY ("repaidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryAdvanceInstalment" ADD CONSTRAINT "SalaryAdvanceInstalment_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "SalaryAdvance"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One running advance per employee.
CREATE UNIQUE INDEX "SalaryAdvance_one_active_per_employee_key"
ON "SalaryAdvance" ("employeeId")
WHERE "status" = 'ACTIVE';

ALTER TABLE "SalaryAdvance"
  ADD CONSTRAINT "SalaryAdvance_amount_check" CHECK ("amount" > 0 AND "amount" <= 1000000),
  ADD CONSTRAINT "SalaryAdvance_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 3 AND 500),
  ADD CONSTRAINT "SalaryAdvance_advanceNo_check" CHECK (char_length(btrim("advanceNo")) > 0),
  ADD CONSTRAINT "SalaryAdvance_reference_check" CHECK (
    ("reference" IS NULL OR char_length("reference") <= 100)
    AND ("repaidReference" IS NULL OR char_length("repaidReference") <= 100)
  ),
  -- Paid back at once: all of it or none of it, and only on a closed advance.
  ADD CONSTRAINT "SalaryAdvance_repaid_check" CHECK (
    ("repaidOn" IS NULL AND "repaidAmount" IS NULL AND "repaidMethod" IS NULL AND "repaidAt" IS NULL)
    OR ("repaidOn" IS NOT NULL AND "repaidAmount" > 0 AND "repaidMethod" IS NOT NULL
        AND "repaidAt" IS NOT NULL AND "status" = 'CLOSED')
  ),
  -- Cancelled exactly when it has a cancel reason and time.
  ADD CONSTRAINT "SalaryAdvance_cancel_check" CHECK (
    ("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL)
    AND ("cancelledAt" IS NULL OR char_length(btrim(coalesce("cancelReason", ''))) BETWEEN 3 AND 500)
  );

ALTER TABLE "SalaryAdvanceInstalment"
  ADD CONSTRAINT "SalaryAdvanceInstalment_amount_check" CHECK ("amount" > 0),
  ADD CONSTRAINT "SalaryAdvanceInstalment_instalmentNo_check" CHECK ("instalmentNo" BETWEEN 1 AND 36),
  ADD CONSTRAINT "SalaryAdvanceInstalment_month_check" CHECK (EXTRACT(DAY FROM "month") = 1);

-- The employee belongs to the advance's branch.
CREATE OR REPLACE FUNCTION "assert_salary_advance_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Employee" WHERE "id" = NEW."employeeId" AND "branchId" = NEW."branchId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary advance %s: the employee is not in this branch', NEW."advanceNo");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryAdvance_fits_check" BEFORE INSERT OR UPDATE OF "branchId", "employeeId" ON "SalaryAdvance"
FOR EACH ROW EXECUTE FUNCTION "assert_salary_advance_fits"();

-- The instalments add up to the advance, checked when the transaction
-- commits so an advance and its instalments can be written together.
CREATE OR REPLACE FUNCTION "assert_salary_advance_total"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target UUID;
  expected NUMERIC;
  total NUMERIC;
BEGIN
  IF TG_TABLE_NAME = 'SalaryAdvance' THEN
    target := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    target := OLD."advanceId";
  ELSE
    target := NEW."advanceId";
  END IF;
  SELECT "amount" INTO expected FROM "SalaryAdvance" WHERE "id" = target;
  IF expected IS NULL THEN
    RETURN NULL; -- the advance itself was deleted
  END IF;
  SELECT coalesce(sum("amount"), 0) INTO total FROM "SalaryAdvanceInstalment" WHERE "advanceId" = target;
  IF total <> expected THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Salary advance %s: the instalments add up to %s, not %s', target, total, expected);
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "SalaryAdvance_total_check"
AFTER INSERT OR UPDATE OF "amount" ON "SalaryAdvance"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_salary_advance_total"();

CREATE CONSTRAINT TRIGGER "SalaryAdvanceInstalment_total_check"
AFTER INSERT OR UPDATE OR DELETE ON "SalaryAdvanceInstalment"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_salary_advance_total"();

-- A deducted or repaid instalment keeps its month and amount, and is never
-- deleted.
CREATE OR REPLACE FUNCTION "guard_salary_advance_instalment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."status" <> 'PENDING' AND (
    TG_OP = 'DELETE'
    OR NEW."month" IS DISTINCT FROM OLD."month"
    OR NEW."amount" IS DISTINCT FROM OLD."amount"
    OR NEW."advanceId" IS DISTINCT FROM OLD."advanceId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Instalment %s of advance %s is %s and cannot change', OLD."instalmentNo", OLD."advanceId", OLD."status");
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SalaryAdvanceInstalment_guard" BEFORE UPDATE OR DELETE ON "SalaryAdvanceInstalment"
FOR EACH ROW EXECUTE FUNCTION "guard_salary_advance_instalment"();


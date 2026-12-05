-- Moving a student between branches with a Transfer Certificate, and TCs for
-- students who leave (client decision 30, 2026-11-25). See docs/TRANSFERS.md.
-- The old branch requests and approves (issuing the TC); the new branch accepts,
-- which makes a new student record there. StudentTransfer, DocumentRequest and
-- DocumentIssue had no rows.

-- AlterTable
ALTER TABLE "DocumentIssue" ADD COLUMN     "printCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "StudentTransfer" ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "closedById" UUID,
ADD COLUMN     "closedReason" TEXT,
ADD COLUMN     "effectiveDate" DATE,
ADD COLUMN     "tcIssueId" UUID,
ADD COLUMN     "toStudentId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "StudentTransfer_tcIssueId_key" ON "StudentTransfer"("tcIssueId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentTransfer_toStudentId_key" ON "StudentTransfer"("toStudentId");

-- AddForeignKey
ALTER TABLE "StudentTransfer" ADD CONSTRAINT "StudentTransfer_toStudentId_fkey" FOREIGN KEY ("toStudentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTransfer" ADD CONSTRAINT "StudentTransfer_tcIssueId_fkey" FOREIGN KEY ("tcIssueId") REFERENCES "DocumentIssue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentTransfer" ADD CONSTRAINT "StudentTransfer_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "StudentTransfer"
  ADD CONSTRAINT "StudentTransfer_branches_check" CHECK ("fromBranchId" <> "toBranchId"),
  -- Each state has what it needs.
  ADD CONSTRAINT "StudentTransfer_state_check" CHECK (
    "effectiveDate" IS NOT NULL
    AND ("status" NOT IN ('APPROVED', 'COMPLETED') OR ("approvedAt" IS NOT NULL AND "tcIssueId" IS NOT NULL))
    AND ("status" <> 'COMPLETED' OR (
      "completedAt" IS NOT NULL AND "toStudentId" IS NOT NULL AND "toEnrollmentId" IS NOT NULL
    ))
    AND ("status" NOT IN ('REJECTED', 'CANCELLED') OR (
      "closedAt" IS NOT NULL AND char_length(btrim(coalesce("closedReason", ''))) BETWEEN 3 AND 500
    ))
    AND ("reason" IS NULL OR char_length("reason") <= 500)
  );

ALTER TABLE "DocumentIssue"
  ADD CONSTRAINT "DocumentIssue_print_check" CHECK ("printCount" >= 0),
  -- Cancelled exactly when it has a cancel time and a reason.
  ADD CONSTRAINT "DocumentIssue_cancel_check" CHECK (
    ("cancelledAt" IS NULL AND "cancellationReason" IS NULL)
    OR ("cancelledAt" IS NOT NULL AND char_length(btrim(coalesce("cancellationReason", ''))) BETWEEN 3 AND 500)
  );

-- A transfer's student is in the old branch, the new student record in the new
-- branch, and the enrollments and TC belong to those branches.
CREATE OR REPLACE FUNCTION "assert_student_transfer_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Student" WHERE "id" = NEW."studentId" AND "branchId" = NEW."fromBranchId") THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Transfer %s: the student is not in the branch it leaves', NEW."id");
  END IF;
  IF NEW."toStudentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Student" WHERE "id" = NEW."toStudentId" AND "branchId" = NEW."toBranchId"
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Transfer %s: the new student record is not in the branch it joins', NEW."id");
  END IF;
  IF NEW."fromEnrollmentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Enrollment" WHERE "id" = NEW."fromEnrollmentId" AND "studentId" = NEW."studentId"
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Transfer %s: the old enrollment is not the student''s', NEW."id");
  END IF;
  IF NEW."toEnrollmentId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Enrollment" WHERE "id" = NEW."toEnrollmentId" AND "studentId" = NEW."toStudentId"
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Transfer %s: the new enrollment is not the new student record''s', NEW."id");
  END IF;
  IF NEW."tcIssueId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "DocumentIssue" WHERE "id" = NEW."tcIssueId" AND "branchId" = NEW."fromBranchId"
      AND "type" = 'TRANSFER_CERTIFICATE'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Transfer %s: the TC is not one of the old branch', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentTransfer_fits_check" BEFORE INSERT OR UPDATE ON "StudentTransfer"
FOR EACH ROW EXECUTE FUNCTION "assert_student_transfer_fits"();


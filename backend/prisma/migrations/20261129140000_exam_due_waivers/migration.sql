-- Fees and exams (Phase 8 step 7). See docs/FEES.md. Client decisions
-- (2026-11-25) 17-18: no admit card and no result while fees up to the exam
-- month are unpaid, unless the head of institution waives it with a reason.

-- CreateEnum
CREATE TYPE "ExamDueWaiverKind" AS ENUM ('ADMIT_CARD', 'EXAM_RESULT', 'ANNUAL_RESULT');

-- CreateTable
CREATE TABLE "ExamDueWaiver" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "kind" "ExamDueWaiverKind" NOT NULL,
    "examId" UUID,
    "academicYearId" UUID,
    "reason" TEXT NOT NULL,
    "waivedById" UUID,
    "waivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),
    "withdrawnById" UUID,
    "withdrawReason" TEXT,

    CONSTRAINT "ExamDueWaiver_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamDueWaiver_examId_studentId_idx" ON "ExamDueWaiver"("examId", "studentId");

-- CreateIndex
CREATE INDEX "ExamDueWaiver_academicYearId_studentId_idx" ON "ExamDueWaiver"("academicYearId", "studentId");

-- CreateIndex
CREATE INDEX "ExamDueWaiver_studentId_idx" ON "ExamDueWaiver"("studentId");

-- CreateIndex
CREATE INDEX "ExamDueWaiver_branchId_idx" ON "ExamDueWaiver"("branchId");

-- CreateIndex
CREATE INDEX "ExamDueWaiver_waivedById_idx" ON "ExamDueWaiver"("waivedById");

-- CreateIndex
CREATE INDEX "ExamDueWaiver_withdrawnById_idx" ON "ExamDueWaiver"("withdrawnById");

-- AddForeignKey
ALTER TABLE "ExamDueWaiver" ADD CONSTRAINT "ExamDueWaiver_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamDueWaiver" ADD CONSTRAINT "ExamDueWaiver_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamDueWaiver" ADD CONSTRAINT "ExamDueWaiver_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamDueWaiver" ADD CONSTRAINT "ExamDueWaiver_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamDueWaiver" ADD CONSTRAINT "ExamDueWaiver_waivedById_fkey" FOREIGN KEY ("waivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamDueWaiver" ADD CONSTRAINT "ExamDueWaiver_withdrawnById_fkey" FOREIGN KEY ("withdrawnById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- An exam waiver names an exam; an annual one names a year. Both need a
-- reason, and a withdrawn waiver needs its time and reason.
ALTER TABLE "ExamDueWaiver"
  ADD CONSTRAINT "ExamDueWaiver_target_check" CHECK (
    ("kind" IN ('ADMIT_CARD', 'EXAM_RESULT') AND "examId" IS NOT NULL AND "academicYearId" IS NULL)
    OR ("kind" = 'ANNUAL_RESULT' AND "academicYearId" IS NOT NULL AND "examId" IS NULL)
  ),
  ADD CONSTRAINT "ExamDueWaiver_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 3 AND 500),
  ADD CONSTRAINT "ExamDueWaiver_withdraw_check" CHECK (
    ("withdrawnAt" IS NULL AND "withdrawReason" IS NULL)
    OR ("withdrawnAt" IS NOT NULL AND char_length(btrim(coalesce("withdrawReason", ''))) BETWEEN 3 AND 500)
  );

-- One live waiver per kind, target and student.
CREATE UNIQUE INDEX "ExamDueWaiver_exam_live_key" ON "ExamDueWaiver"("kind", "examId", "studentId")
WHERE "withdrawnAt" IS NULL AND "examId" IS NOT NULL;

CREATE UNIQUE INDEX "ExamDueWaiver_year_live_key" ON "ExamDueWaiver"("kind", "academicYearId", "studentId")
WHERE "withdrawnAt" IS NULL AND "academicYearId" IS NOT NULL;

-- The student, exam and year belong to the waiver's branch.
CREATE TRIGGER "ExamDueWaiver_branch_refs_check" BEFORE INSERT OR UPDATE ON "ExamDueWaiver"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false','Exam','examId','false','AcademicYear','academicYearId','false');

-- A waiver is history: only withdrawing it may change it, once.
CREATE OR REPLACE FUNCTION "assert_exam_due_waiver_kept"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."withdrawnAt" IS NOT NULL
    OR NEW."branchId" IS DISTINCT FROM OLD."branchId"
    OR NEW."studentId" IS DISTINCT FROM OLD."studentId"
    OR NEW."kind" IS DISTINCT FROM OLD."kind"
    OR NEW."examId" IS DISTINCT FROM OLD."examId"
    OR NEW."academicYearId" IS DISTINCT FROM OLD."academicYearId"
    OR NEW."reason" IS DISTINCT FROM OLD."reason"
    OR NEW."waivedAt" IS DISTINCT FROM OLD."waivedAt" THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Exam due waiver %s can only be withdrawn, once', OLD."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ExamDueWaiver_kept_check" BEFORE UPDATE ON "ExamDueWaiver"
FOR EACH ROW EXECUTE FUNCTION "assert_exam_due_waiver_kept"();

-- Phase 7.1: semesters and exam setup.
-- Exams sit under a semester (1st / 2nd / Final Semester) inside an academic year.

-- AlterTable
ALTER TABLE "Exam" ADD COLUMN     "semesterId" UUID;

-- CreateTable
CREATE TABLE "Semester" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "academicYearId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "startDate" DATE,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Semester_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Semester_branchId_academicYearId_idx" ON "Semester"("branchId", "academicYearId");

-- CreateIndex
CREATE UNIQUE INDEX "Semester_academicYearId_name_key" ON "Semester"("academicYearId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Semester_academicYearId_sequence_key" ON "Semester"("academicYearId", "sequence");

-- CreateIndex
CREATE INDEX "Exam_semesterId_idx" ON "Exam"("semesterId");

-- AddForeignKey
ALTER TABLE "Semester" ADD CONSTRAINT "Semester_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Semester" ADD CONSTRAINT "Semester_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "Semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written integrity rules (not expressible in the Prisma schema).

ALTER TABLE "Semester" ADD CONSTRAINT "Semester_sequence_check" CHECK ("sequence" BETWEEN 1 AND 12);
ALTER TABLE "Semester" ADD CONSTRAINT "Semester_name_check" CHECK (length(btrim("name")) > 0);
ALTER TABLE "Semester" ADD CONSTRAINT "Semester_date_order_check"
  CHECK ("startDate" IS NULL OR "endDate" IS NULL OR "startDate" <= "endDate");
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_date_order_check"
  CHECK ("startDate" IS NULL OR "endDate" IS NULL OR "startDate" <= "endDate");

CREATE TRIGGER "Semester_branch_refs_check" BEFORE INSERT OR UPDATE ON "Semester"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('AcademicYear','academicYearId','false');

-- The exam's semester must belong to the same branch ...
DROP TRIGGER "Exam_branch_refs_check" ON "Exam";
CREATE TRIGGER "Exam_branch_refs_check" BEFORE INSERT OR UPDATE ON "Exam"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('AcademicYear','academicYearId','false','Class','classId','false','ExamType','examTypeId','true','Semester','semesterId','false');

-- ... and to the same academic year.
CREATE OR REPLACE FUNCTION "assert_exam_semester_year"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."semesterId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Semester"
    WHERE "id" = NEW."semesterId" AND "academicYearId" = NEW."academicYearId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Exam %s: semester %s is not part of academic year %s', NEW."id", NEW."semesterId", NEW."academicYearId");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Exam_semester_year_check" BEFORE INSERT OR UPDATE ON "Exam"
FOR EACH ROW EXECUTE FUNCTION "assert_exam_semester_year"();

-- Organization-wide exam types agreed with the client (2026-11-23).
-- Branches may add their own types; these are shared by every branch.
INSERT INTO "ExamType" ("id", "branchId", "name", "code", "status")
SELECT gen_random_uuid(), NULL, seed.name, seed.code, 'ACTIVE'
FROM (VALUES
  ('Tutorial', 'TUTORIAL'),
  ('Half-yearly', 'HALF_YEARLY'),
  ('Semester Final', 'SEMESTER_FINAL'),
  ('Annual', 'ANNUAL')
) AS seed(name, code)
WHERE NOT EXISTS (
  SELECT 1 FROM "ExamType" existing WHERE existing."branchId" IS NULL AND existing."code" = seed.code
);

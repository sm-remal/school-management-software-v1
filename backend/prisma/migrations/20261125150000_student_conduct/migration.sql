-- Conduct grades (Phase 7 step 7 part 2). See docs/CONDUCT.md.
-- The class teacher gives each student A, B, C or D once per semester. The
-- grade is shown on the report card and is not part of the GPA.

-- CreateEnum
CREATE TYPE "ConductGrade" AS ENUM ('A', 'B', 'C', 'D');

-- CreateTable
CREATE TABLE "StudentConduct" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "semesterId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "grade" "ConductGrade" NOT NULL,
    "remarks" TEXT,
    "enteredById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentConduct_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StudentConduct_remarks_check" CHECK ("remarks" IS NULL OR char_length("remarks") <= 200)
);

-- CreateIndex
CREATE INDEX "StudentConduct_branchId_semesterId_sectionId_idx" ON "StudentConduct"("branchId", "semesterId", "sectionId");

-- CreateIndex
CREATE INDEX "StudentConduct_studentId_idx" ON "StudentConduct"("studentId");

-- CreateIndex
CREATE INDEX "StudentConduct_sectionId_idx" ON "StudentConduct"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentConduct_semesterId_studentId_key" ON "StudentConduct"("semesterId", "studentId");

-- AddForeignKey
ALTER TABLE "StudentConduct" ADD CONSTRAINT "StudentConduct_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentConduct" ADD CONSTRAINT "StudentConduct_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "Semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentConduct" ADD CONSTRAINT "StudentConduct_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentConduct" ADD CONSTRAINT "StudentConduct_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentConduct" ADD CONSTRAINT "StudentConduct_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The semester and the section must belong to the row's branch and to the
-- same academic year, and the student must be enrolled in that section in
-- that year.
CREATE OR REPLACE FUNCTION "assert_student_conduct_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  semester_row RECORD;
  section_row RECORD;
BEGIN
  SELECT "branchId", "academicYearId" INTO semester_row FROM "Semester" WHERE "id" = NEW."semesterId";
  SELECT "branchId", "academicYearId" INTO section_row FROM "Section" WHERE "id" = NEW."sectionId";
  IF semester_row."branchId" <> NEW."branchId" OR section_row."branchId" <> NEW."branchId" THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Conduct %s: the semester and section must belong to the branch', NEW."id");
  END IF;
  IF semester_row."academicYearId" <> section_row."academicYearId" THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Conduct %s: the section is not in the semester''s academic year', NEW."id");
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "Enrollment"
    WHERE "studentId" = NEW."studentId"
      AND "academicYearId" = semester_row."academicYearId"
      AND "sectionId" = NEW."sectionId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Conduct %s: the student is not enrolled in the section', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentConduct_fits_check" BEFORE INSERT OR UPDATE ON "StudentConduct"
FOR EACH ROW EXECUTE FUNCTION "assert_student_conduct_fits"();

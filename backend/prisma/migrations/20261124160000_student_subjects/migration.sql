-- Student subject choice (Phase 7, before results). See docs/STUDENT_SUBJECTS.md.
-- A student chooses the optional and 4th subjects of their class. Compulsory
-- subjects apply to everyone and are not stored here.

-- A student has at most one 4th subject.
CREATE UNIQUE INDEX "StudentSubject_one_fourth_key" ON "StudentSubject"("enrollmentId") WHERE "role" = 'FOURTH';

-- The class subject must belong to the student's class and year, must not be
-- compulsory, and a "4th subject only" class subject can only be taken as 4th.
CREATE OR REPLACE FUNCTION "assert_student_subject_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  enrolled RECORD;
  offered RECORD;
BEGIN
  SELECT "classId", "academicYearId" INTO enrolled FROM "Enrollment" WHERE "id" = NEW."enrollmentId";
  SELECT "classId", "academicYearId", "role" INTO offered FROM "ClassSubject" WHERE "id" = NEW."classSubjectId";
  IF enrolled."classId" IS DISTINCT FROM offered."classId"
    OR enrolled."academicYearId" IS DISTINCT FROM offered."academicYearId" THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Student subject %s: the subject is not offered in the student''s class and year', NEW."id");
  END IF;
  IF offered."role" = 'COMPULSORY' OR NEW."role" = 'COMPULSORY' THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Student subject %s: compulsory subjects are not chosen', NEW."id");
  END IF;
  IF offered."role" = 'FOURTH' AND NEW."role" <> 'FOURTH' THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Student subject %s: this subject can only be taken as the 4th subject', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentSubject_fits_check" BEFORE INSERT OR UPDATE ON "StudentSubject"
FOR EACH ROW EXECUTE FUNCTION "assert_student_subject_fits"();

-- A choice cannot be removed (or moved) once the student has marks in it.
CREATE OR REPLACE FUNCTION "assert_student_subject_unmarked"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW."enrollmentId" = OLD."enrollmentId"
    AND NEW."classSubjectId" = OLD."classSubjectId" THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM "Enrollment" e
    JOIN "ClassSubject" cs ON cs."id" = OLD."classSubjectId"
    JOIN "Exam" x ON x."academicYearId" = e."academicYearId" AND x."classId" = e."classId"
    JOIN "StudentMark" m ON m."examId" = x."id" AND m."studentId" = e."studentId" AND m."subjectId" = cs."subjectId"
    WHERE e."id" = OLD."enrollmentId"
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514',
      MESSAGE = format('Student subject %s has marks and cannot be removed', OLD."id");
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentSubject_unmarked_check" BEFORE UPDATE OR DELETE ON "StudentSubject"
FOR EACH ROW EXECUTE FUNCTION "assert_student_subject_unmarked"();

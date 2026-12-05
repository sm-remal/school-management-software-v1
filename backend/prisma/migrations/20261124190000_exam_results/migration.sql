-- Single-exam results (Phase 7.6). See docs/RESULTS.md.
-- Results are calculated from locked marks with the grading scale in effect
-- on the exam's start date, then published by an administrator.

ALTER TABLE "StudentResult"
  ADD CONSTRAINT "StudentResult_gpa_check" CHECK ("gpa" IS NULL OR ("gpa" >= 0 AND "gpa" <= 10)),
  ADD CONSTRAINT "StudentResult_rank_check" CHECK (
    ("classRank" IS NULL OR "classRank" > 0) AND ("sectionRank" IS NULL OR "sectionRank" > 0)
  ),
  -- Only students who passed get a merit position.
  ADD CONSTRAINT "StudentResult_rank_passed_check" CHECK (
    "outcome" = 'PASSED' OR ("classRank" IS NULL AND "sectionRank" IS NULL)
  ),
  ADD CONSTRAINT "StudentResult_published_check" CHECK (
    "status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL
  );

ALTER TABLE "StudentMark"
  ADD CONSTRAINT "StudentMark_grade_point_check" CHECK ("gradePoint" IS NULL OR ("gradePoint" >= 0 AND "gradePoint" <= 10));

-- Marks of a published exam cannot change (not even unlocking); unpublish first.
-- The saved grade and grade point may still be written by the result step.
CREATE OR REPLACE FUNCTION "assert_student_mark_unpublished"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Exam" WHERE "id" = OLD."examId" AND "status" = 'PUBLISHED') THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('Mark %s belongs to a published exam', OLD."id");
    END IF;
    IF NEW."cqMarks" IS DISTINCT FROM OLD."cqMarks"
      OR NEW."mcqMarks" IS DISTINCT FROM OLD."mcqMarks"
      OR NEW."totalMarks" IS DISTINCT FROM OLD."totalMarks"
      OR NEW."isAbsent" IS DISTINCT FROM OLD."isAbsent"
      OR NEW."remarks" IS DISTINCT FROM OLD."remarks"
      OR NEW."status" IS DISTINCT FROM OLD."status" THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('Mark %s belongs to a published exam', OLD."id");
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentMark_published_check" BEFORE UPDATE OR DELETE ON "StudentMark"
FOR EACH ROW EXECUTE FUNCTION "assert_student_mark_unpublished"();

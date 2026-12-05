-- Marks entry (Phase 7.4). See docs/MARKS.md.
-- A mark sheet is one exam + section + subject. The subject teacher enters
-- marks, the class teacher verifies and locks, and an administrator can unlock
-- with a reason. Practical marks are not used (client: CQ, or CQ + MCQ).

ALTER TABLE "StudentMark"
  ADD CONSTRAINT "StudentMark_marks_non_negative_check" CHECK (
    ("cqMarks" IS NULL OR "cqMarks" >= 0) AND
    ("mcqMarks" IS NULL OR "mcqMarks" >= 0) AND
    ("practicalMarks" IS NULL OR "practicalMarks" >= 0) AND
    ("otherMarks" IS NULL OR "otherMarks" >= 0)
  ),
  -- An absent student has no marks.
  ADD CONSTRAINT "StudentMark_absent_check" CHECK (
    NOT "isAbsent" OR (
      "cqMarks" IS NULL AND "mcqMarks" IS NULL AND "practicalMarks" IS NULL AND
      "otherMarks" IS NULL AND "totalMarks" IS NULL
    )
  ),
  -- The total is the sum of the parts; a row with no CQ marks is "not entered yet".
  ADD CONSTRAINT "StudentMark_total_check" CHECK (
    "isAbsent" OR (
      "cqMarks" IS NULL AND "mcqMarks" IS NULL AND "practicalMarks" IS NULL AND
      "otherMarks" IS NULL AND "totalMarks" IS NULL
    ) OR (
      "cqMarks" IS NOT NULL AND
      "totalMarks" = "cqMarks" + COALESCE("mcqMarks", 0) + COALESCE("practicalMarks", 0) + COALESCE("otherMarks", 0)
    )
  ),
  ADD CONSTRAINT "StudentMark_locked_check" CHECK (
    "status" <> 'LOCKED' OR ("lockedAt" IS NOT NULL AND "verifiedAt" IS NOT NULL)
  ),
  ADD CONSTRAINT "StudentMark_remarks_check" CHECK ("remarks" IS NULL OR char_length("remarks") <= 200);

ALTER TABLE "MarkHistory"
  ADD CONSTRAINT "MarkHistory_action_check" CHECK (
    "action" IN ('ENTERED', 'UPDATED', 'SUBMITTED', 'RETURNED', 'LOCKED', 'UNLOCKED')
  ),
  ADD CONSTRAINT "MarkHistory_reason_check" CHECK (
    "action" NOT IN ('RETURNED', 'UNLOCKED') OR btrim(COALESCE("reason", '')) <> ''
  );

-- Marks must belong to a subject of the exam and fit its marks split.
CREATE OR REPLACE FUNCTION "assert_student_mark_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  split RECORD;
BEGIN
  SELECT "cqFullMarks", "mcqFullMarks" INTO split
  FROM "ExamSubject"
  WHERE "examId" = NEW."examId" AND "subjectId" = NEW."subjectId";
  IF NOT FOUND THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Mark %s: subject %s is not part of exam %s', NEW."id", NEW."subjectId", NEW."examId");
  END IF;
  IF NEW."cqMarks" IS NOT NULL AND NEW."cqMarks" > COALESCE(split."cqFullMarks", 0) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('Mark %s: CQ marks exceed the full marks', NEW."id");
  END IF;
  IF NEW."mcqMarks" IS NOT NULL AND (split."mcqFullMarks" IS NULL OR NEW."mcqMarks" > split."mcqFullMarks") THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('Mark %s: MCQ marks exceed the full marks', NEW."id");
  END IF;
  IF NEW."practicalMarks" IS NOT NULL OR NEW."otherMarks" IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('Mark %s: practical and other marks are not used', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentMark_fits_check" BEFORE INSERT OR UPDATE ON "StudentMark"
FOR EACH ROW EXECUTE FUNCTION "assert_student_mark_fits"();

-- Locked marks cannot change or be deleted. Unlocking changes only the status.
CREATE OR REPLACE FUNCTION "assert_student_mark_unlocked"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD."status" = 'LOCKED' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('Mark %s is locked and cannot be deleted', OLD."id");
    END IF;
    IF NEW."cqMarks" IS DISTINCT FROM OLD."cqMarks"
      OR NEW."mcqMarks" IS DISTINCT FROM OLD."mcqMarks"
      OR NEW."totalMarks" IS DISTINCT FROM OLD."totalMarks"
      OR NEW."isAbsent" IS DISTINCT FROM OLD."isAbsent"
      OR NEW."remarks" IS DISTINCT FROM OLD."remarks"
      OR NEW."studentId" IS DISTINCT FROM OLD."studentId"
      OR NEW."subjectId" IS DISTINCT FROM OLD."subjectId"
      OR NEW."examId" IS DISTINCT FROM OLD."examId" THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = format('Mark %s is locked; unlock it before changing it', OLD."id");
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentMark_lock_check" BEFORE UPDATE OR DELETE ON "StudentMark"
FOR EACH ROW EXECUTE FUNCTION "assert_student_mark_unlocked"();

-- Phase 7.2: exam subjects and schedule. No column changes; integrity rules only.

-- Marks: CQ is always present; MCQ and practical are optional parts.
-- Full marks are the sum of the parts, and pass marks lie within full marks.
ALTER TABLE "ExamSubject"
  ADD CONSTRAINT "ExamSubject_cq_marks_check" CHECK ("cqFullMarks" IS NULL OR "cqFullMarks" > 0),
  ADD CONSTRAINT "ExamSubject_mcq_marks_check" CHECK ("mcqFullMarks" IS NULL OR "mcqFullMarks" > 0),
  ADD CONSTRAINT "ExamSubject_practical_marks_check" CHECK ("practicalFullMarks" IS NULL OR "practicalFullMarks" > 0),
  ADD CONSTRAINT "ExamSubject_full_marks_check" CHECK (
    "fullMarks" IS NULL OR (
      "fullMarks" > 0 AND
      "fullMarks" = COALESCE("cqFullMarks", 0) + COALESCE("mcqFullMarks", 0) + COALESCE("practicalFullMarks", 0)
    )
  ),
  ADD CONSTRAINT "ExamSubject_pass_marks_check" CHECK (
    "passMarks" IS NULL OR ("passMarks" >= 0 AND "fullMarks" IS NOT NULL AND "passMarks" <= "fullMarks")
  ),
  ADD CONSTRAINT "ExamSubject_time_pair_check" CHECK (("startTime" IS NULL) = ("endTime" IS NULL)),
  ADD CONSTRAINT "ExamSubject_room_check" CHECK ("room" IS NULL OR length(btrim("room")) > 0);

-- ExamSubject has no branchId of its own: the subject must belong to the
-- exam's branch.
CREATE OR REPLACE FUNCTION "assert_exam_subject_branch"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  exam_branch uuid;
  subject_branch uuid;
BEGIN
  SELECT "branchId" INTO exam_branch FROM "Exam" WHERE "id" = NEW."examId";
  SELECT "branchId" INTO subject_branch FROM "Subject" WHERE "id" = NEW."subjectId";
  IF exam_branch IS DISTINCT FROM subject_branch THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Branch mismatch on ExamSubject: exam branch %s, subject branch %s', exam_branch, subject_branch);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ExamSubject_branch_check" BEFORE INSERT OR UPDATE ON "ExamSubject"
FOR EACH ROW EXECUTE FUNCTION "assert_exam_subject_branch"();

-- Routine lookups by date.
CREATE INDEX "ExamSubject_examId_examDate_idx" ON "ExamSubject"("examId", "examDate");

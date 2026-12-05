-- Grading scales (Phase 7.5). See docs/EXAMS.md.
-- The client chose the Bangladesh board scale. Organization-wide scales
-- (no branch, class, group or medium) are versioned by effective dates.

ALTER TABLE "GradingScale"
  ADD CONSTRAINT "GradingScale_name_check" CHECK (btrim("name") <> '');

ALTER TABLE "GradeBand"
  ADD CONSTRAINT "GradeBand_grade_check" CHECK (btrim("grade") <> '' AND char_length("grade") <= 5);

-- Two organization-wide versions may not cover the same day.
-- A NULL effectiveFrom means "from the beginning"; a NULL effectiveTo means "until replaced".
ALTER TABLE "GradingScale"
  ADD CONSTRAINT "GradingScale_global_no_overlap" EXCLUDE USING gist (
    daterange("effectiveFrom", "effectiveTo", '[]') WITH &&
  ) WHERE ("branchId" IS NULL AND "classId" IS NULL AND "groupStreamId" IS NULL AND "mediumId" IS NULL);

-- Results keep the scale they were calculated with, so a scale that results
-- use may not lose or change its bands, and may not be deleted.
CREATE OR REPLACE FUNCTION "assert_grade_band_unused"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND EXISTS (
    SELECT 1 FROM "StudentResult" WHERE "gradingScaleId" = OLD."gradingScaleId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Grading scale %s is used by results; its bands cannot change', OLD."gradingScaleId");
  END IF;
  IF TG_OP <> 'DELETE' AND EXISTS (
    SELECT 1 FROM "StudentResult" WHERE "gradingScaleId" = NEW."gradingScaleId"
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Grading scale %s is used by results; its bands cannot change', NEW."gradingScaleId");
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "GradeBand_unused_check" BEFORE INSERT OR UPDATE OR DELETE ON "GradeBand"
FOR EACH ROW EXECUTE FUNCTION "assert_grade_band_unused"();

CREATE OR REPLACE FUNCTION "assert_grading_scale_unused"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "StudentResult" WHERE "gradingScaleId" = OLD."id") THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Grading scale %s is used by results and cannot be deleted', OLD."id");
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER "GradingScale_unused_check" BEFORE DELETE ON "GradingScale"
FOR EACH ROW EXECUTE FUNCTION "assert_grading_scale_unused"();

-- The Bangladesh board scale, effective from the beginning.
-- maxPercent is the next band's minPercent minus 0.01 (the top band ends at 100).
WITH scale AS (
  INSERT INTO "GradingScale" ("id", "name", "isActive")
  SELECT gen_random_uuid(), 'Bangladesh board scale', true
  WHERE NOT EXISTS (
    SELECT 1 FROM "GradingScale"
    WHERE "branchId" IS NULL AND "classId" IS NULL AND "groupStreamId" IS NULL AND "mediumId" IS NULL
  )
  RETURNING "id"
)
INSERT INTO "GradeBand" ("id", "gradingScaleId", "grade", "minPercent", "maxPercent", "gradePoint")
SELECT gen_random_uuid(), scale."id", band.grade, band.min_percent, band.max_percent, band.grade_point
FROM scale
CROSS JOIN (VALUES
  ('A+', 80.00, 100.00, 5.00),
  ('A', 70.00, 79.99, 4.00),
  ('A-', 60.00, 69.99, 3.50),
  ('B', 50.00, 59.99, 3.00),
  ('C', 40.00, 49.99, 2.00),
  ('D', 33.00, 39.99, 1.00),
  ('F', 0.00, 32.99, 0.00)
) AS band(grade, min_percent, max_percent, grade_point);

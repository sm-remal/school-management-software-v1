-- Substitute routine (task 6.3; see docs/SUBSTITUTE_ROUTINE.md).
-- One-day substitutes are ClassRoutine rows with substituteDate set. The
-- unique indexes ClassRoutine_substitute_section_slot_key and
-- ClassRoutine_substitute_teacher_slot_key (integrity_hardening) already stop
-- double booking among substitutes; regular-versus-substitute clashes are
-- checked in the service.

-- Substitutes for a branch and date.
CREATE INDEX "ClassRoutine_branchId_substituteDate_idx" ON "ClassRoutine"("branchId", "substituteDate");

-- A regular entry has no substitute fields. A substitute entry has a date and
-- a substitute teacher, and that teacher is not the one being covered.
ALTER TABLE "ClassRoutine"
  ADD CONSTRAINT "ClassRoutine_substitute_shape_check" CHECK (
    ("substituteDate" IS NULL AND "isSubstitute" = false AND "substituteForEmployeeId" IS NULL)
    OR (
      "substituteDate" IS NOT NULL
      AND "isSubstitute" = true
      AND "teacherEmployeeId" IS NOT NULL
      AND ("substituteForEmployeeId" IS NULL OR "substituteForEmployeeId" <> "teacherEmployeeId")
    )
  );

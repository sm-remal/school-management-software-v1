-- Promotion decisions (Phase 7 step 7 part 4). See docs/PROMOTION.md.
-- A student who does not pass the annual result is not promoted, unless the
-- head of institution allows it with a written reason. The decision is kept
-- here, apart from AnnualResult, so recalculating does not lose it.

-- CreateTable
CREATE TABLE "PromotionDecision" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "academicYearId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromotionDecision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PromotionDecision_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 3 AND 500)
);

-- CreateIndex
CREATE INDEX "PromotionDecision_branchId_academicYearId_classId_idx" ON "PromotionDecision"("branchId", "academicYearId", "classId");

-- CreateIndex
CREATE INDEX "PromotionDecision_studentId_idx" ON "PromotionDecision"("studentId");

-- CreateIndex
CREATE INDEX "PromotionDecision_classId_idx" ON "PromotionDecision"("classId");

-- CreateIndex
CREATE INDEX "PromotionDecision_decidedById_idx" ON "PromotionDecision"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "PromotionDecision_academicYearId_studentId_key" ON "PromotionDecision"("academicYearId", "studentId");

-- AddForeignKey
ALTER TABLE "PromotionDecision" ADD CONSTRAINT "PromotionDecision_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionDecision" ADD CONSTRAINT "PromotionDecision_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionDecision" ADD CONSTRAINT "PromotionDecision_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionDecision" ADD CONSTRAINT "PromotionDecision_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionDecision" ADD CONSTRAINT "PromotionDecision_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A decision needs the student's published annual result in the same branch,
-- year and class, and that result must not be a pass.
CREATE OR REPLACE FUNCTION "assert_promotion_decision_fits"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "AnnualResult"
    WHERE "academicYearId" = NEW."academicYearId"
      AND "studentId" = NEW."studentId"
      AND "classId" = NEW."classId"
      AND "branchId" = NEW."branchId"
      AND "status" = 'PUBLISHED'
      AND "outcome" <> 'PASSED'
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = format('Promotion decision %s: the student has no published annual result that is not a pass', NEW."id");
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "PromotionDecision_fits_check" BEFORE INSERT OR UPDATE ON "PromotionDecision"
FOR EACH ROW EXECUTE FUNCTION "assert_promotion_decision_fits"();

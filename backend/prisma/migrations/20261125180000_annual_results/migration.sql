-- Annual results (Phase 7 step 7 part 3). See docs/ANNUAL_RESULTS.md.
-- Calculated from the three Semester Final exams of a class with weights
-- 25 / 25 / 50 (client decision 2026-11-25). Attendance marks (1-5) are shown
-- but are not part of the GPA.
-- CreateTable
CREATE TABLE "AnnualResult" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "academicYearId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "sectionId" UUID,
    "gradingScaleId" UUID,
    "totalMarks" DECIMAL(10,2) NOT NULL,
    "gpa" DECIMAL(4,2) NOT NULL,
    "grade" TEXT NOT NULL,
    "outcome" "ResultOutcome" NOT NULL,
    "classRank" INTEGER,
    "sectionRank" INTEGER,
    "attendancePercent" DECIMAL(5,1),
    "attendanceMarks" INTEGER,
    "status" "ResultStatus" NOT NULL DEFAULT 'DRAFT',
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "AnnualResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnualSubjectResult" (
    "id" UUID NOT NULL,
    "annualResultId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "isFourth" BOOLEAN NOT NULL DEFAULT false,
    "components" JSONB NOT NULL,
    "weightedMarks" DECIMAL(5,2) NOT NULL,
    "grade" TEXT NOT NULL,
    "gradePoint" DECIMAL(4,2) NOT NULL,
    "failed" BOOLEAN NOT NULL,

    CONSTRAINT "AnnualSubjectResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AnnualResult_branchId_academicYearId_classId_status_idx" ON "AnnualResult"("branchId", "academicYearId", "classId", "status");

-- CreateIndex
CREATE INDEX "AnnualResult_studentId_idx" ON "AnnualResult"("studentId");

-- CreateIndex
CREATE INDEX "AnnualResult_classId_idx" ON "AnnualResult"("classId");

-- CreateIndex
CREATE INDEX "AnnualResult_sectionId_idx" ON "AnnualResult"("sectionId");

-- CreateIndex
CREATE INDEX "AnnualResult_gradingScaleId_idx" ON "AnnualResult"("gradingScaleId");

-- CreateIndex
CREATE UNIQUE INDEX "AnnualResult_academicYearId_studentId_key" ON "AnnualResult"("academicYearId", "studentId");

-- CreateIndex
CREATE INDEX "AnnualSubjectResult_subjectId_idx" ON "AnnualSubjectResult"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "AnnualSubjectResult_annualResultId_subjectId_key" ON "AnnualSubjectResult"("annualResultId", "subjectId");

-- AddForeignKey
ALTER TABLE "AnnualResult" ADD CONSTRAINT "AnnualResult_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualResult" ADD CONSTRAINT "AnnualResult_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualResult" ADD CONSTRAINT "AnnualResult_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualResult" ADD CONSTRAINT "AnnualResult_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualResult" ADD CONSTRAINT "AnnualResult_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualResult" ADD CONSTRAINT "AnnualResult_gradingScaleId_fkey" FOREIGN KEY ("gradingScaleId") REFERENCES "GradingScale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualSubjectResult" ADD CONSTRAINT "AnnualSubjectResult_annualResultId_fkey" FOREIGN KEY ("annualResultId") REFERENCES "AnnualResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnualSubjectResult" ADD CONSTRAINT "AnnualSubjectResult_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "AnnualResult"
  ADD CONSTRAINT "AnnualResult_gpa_check" CHECK ("gpa" >= 0 AND "gpa" <= 10),
  ADD CONSTRAINT "AnnualResult_total_check" CHECK ("totalMarks" >= 0),
  ADD CONSTRAINT "AnnualResult_rank_check" CHECK (
    ("classRank" IS NULL OR "classRank" > 0) AND ("sectionRank" IS NULL OR "sectionRank" > 0)
  ),
  -- Only passed students have a merit position.
  ADD CONSTRAINT "AnnualResult_rank_passed_check" CHECK (
    "outcome" = 'PASSED' OR ("classRank" IS NULL AND "sectionRank" IS NULL)
  ),
  ADD CONSTRAINT "AnnualResult_attendance_check" CHECK (
    ("attendancePercent" IS NULL AND "attendanceMarks" IS NULL) OR
    ("attendancePercent" BETWEEN 0 AND 100 AND "attendanceMarks" BETWEEN 1 AND 5)
  ),
  ADD CONSTRAINT "AnnualResult_published_check" CHECK (
    ("status" = 'PUBLISHED') = ("publishedAt" IS NOT NULL)
  );

ALTER TABLE "AnnualSubjectResult"
  ADD CONSTRAINT "AnnualSubjectResult_marks_check" CHECK ("weightedMarks" >= 0 AND "weightedMarks" <= 100),
  ADD CONSTRAINT "AnnualSubjectResult_point_check" CHECK ("gradePoint" >= 0 AND "gradePoint" <= 10),
  ADD CONSTRAINT "AnnualSubjectResult_components_check" CHECK (jsonb_typeof("components") = 'array');
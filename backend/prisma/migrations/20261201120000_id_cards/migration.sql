-- CreateEnum
CREATE TYPE "IdCardHolder" AS ENUM ('STUDENT', 'EMPLOYEE');

-- CreateTable
CREATE TABLE "IdCard" (
    "id" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "holderType" "IdCardHolder" NOT NULL,
    "studentId" UUID,
    "employeeId" UUID,
    "academicYearId" UUID,
    "cardNo" TEXT NOT NULL,
    "validUntil" DATE,
    "isDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "snapshot" JSONB NOT NULL,
    "printCount" INTEGER NOT NULL DEFAULT 0,
    "issuedById" UUID,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedAt" TIMESTAMP(3),
    "replacedById" UUID,
    "replacementReason" TEXT,

    CONSTRAINT "IdCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdCard_branchId_holderType_issuedAt_idx" ON "IdCard"("branchId", "holderType", "issuedAt");

-- CreateIndex
CREATE INDEX "IdCard_studentId_academicYearId_idx" ON "IdCard"("studentId", "academicYearId");

-- CreateIndex
CREATE INDEX "IdCard_employeeId_idx" ON "IdCard"("employeeId");

-- CreateIndex
CREATE INDEX "IdCard_academicYearId_idx" ON "IdCard"("academicYearId");

-- CreateIndex
CREATE UNIQUE INDEX "IdCard_branchId_cardNo_key" ON "IdCard"("branchId", "cardNo");

-- AddForeignKey
ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdCard" ADD CONSTRAINT "IdCard_replacedById_fkey" FOREIGN KEY ("replacedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A student card names a student and its academic year; a staff card names an
-- employee only.
ALTER TABLE "IdCard"
  ADD CONSTRAINT "IdCard_holder_check" CHECK (
    ("holderType" = 'STUDENT' AND "studentId" IS NOT NULL AND "academicYearId" IS NOT NULL AND "employeeId" IS NULL)
    OR ("holderType" = 'EMPLOYEE' AND "employeeId" IS NOT NULL AND "studentId" IS NULL AND "academicYearId" IS NULL)
  ),
  ADD CONSTRAINT "IdCard_print_check" CHECK ("printCount" >= 0),
  ADD CONSTRAINT "IdCard_replace_check" CHECK (
    ("replacedAt" IS NULL AND "replacedById" IS NULL AND "replacementReason" IS NULL)
    OR ("replacedAt" IS NOT NULL AND "replacementReason" IS NOT NULL)
  );

-- One current (not replaced) card per student per year, and per employee.
CREATE UNIQUE INDEX "IdCard_student_current_key" ON "IdCard"("studentId", "academicYearId")
  WHERE "studentId" IS NOT NULL AND "replacedAt" IS NULL;
CREATE UNIQUE INDEX "IdCard_employee_current_key" ON "IdCard"("employeeId")
  WHERE "employeeId" IS NOT NULL AND "replacedAt" IS NULL;

-- The student, employee and academic year must belong to the card's branch.
CREATE TRIGGER "IdCard_branch_refs_check" BEFORE INSERT OR UPDATE ON "IdCard"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Student','studentId','false','Employee','employeeId','false','AcademicYear','academicYearId','false');

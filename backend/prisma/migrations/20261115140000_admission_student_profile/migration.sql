-- Phase 5: admission and student profile fields approved as defaults (see docs/ADMISSIONS.md).
-- CreateEnum
CREATE TYPE "ResidentialStatus" AS ENUM ('RESIDENT', 'NON_RESIDENT', 'DAY_CARE');

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "fullNameBn" TEXT,
ADD COLUMN     "isHifz" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "legacyStudentNo" TEXT,
ADD COLUMN     "residentialStatus" "ResidentialStatus";

-- AlterTable
ALTER TABLE "Admission" ADD COLUMN     "applicantNameBn" TEXT,
ADD COLUMN     "documentChecklist" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "fatherPhone" TEXT,
ADD COLUMN     "guardianRelation" "GuardianRelation",
ADD COLUMN     "isHifz" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "motherPhone" TEXT,
ADD COLUMN     "residentialStatus" "ResidentialStatus";

-- CreateIndex
CREATE UNIQUE INDEX "Student_branchId_legacyStudentNo_key" ON "Student"("branchId", "legacyStudentNo");


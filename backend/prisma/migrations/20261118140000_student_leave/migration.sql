-- Student leave (see docs/STUDENT_LEAVE.md).
-- AlterTable: existing rows (if any) get calendar days as a starting value.
ALTER TABLE "StudentLeave" ADD COLUMN     "createdById" UUID,
ADD COLUMN     "days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "requestedBy" TEXT,
ADD COLUMN     "reviewRemarks" TEXT;

UPDATE "StudentLeave" SET "days" = ("toDate" - "fromDate") + 1;
ALTER TABLE "StudentLeave" ALTER COLUMN "days" DROP DEFAULT;
ALTER TABLE "StudentLeave"
  ADD CONSTRAINT "StudentLeave_days_positive_check" CHECK ("days" > 0);

-- AddForeignKey
ALTER TABLE "StudentLeave" ADD CONSTRAINT "StudentLeave_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

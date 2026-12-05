-- Leave management (see docs/LEAVE_MANAGEMENT.md).
-- AlterTable: existing rows (if any) get calendar days as a starting value.
ALTER TABLE "LeaveRequest" ADD COLUMN     "createdById" UUID,
ADD COLUMN     "days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reviewRemarks" TEXT;

UPDATE "LeaveRequest" SET "days" = ("toDate" - "fromDate") + 1;
ALTER TABLE "LeaveRequest" ALTER COLUMN "days" DROP DEFAULT;
ALTER TABLE "LeaveRequest"
  ADD CONSTRAINT "LeaveRequest_days_positive_check" CHECK ("days" > 0);

-- CreateIndex
CREATE INDEX "LeaveRequest_branchId_status_fromDate_idx" ON "LeaveRequest"("branchId", "status", "fromDate");

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Staff attendance saved on a holiday after the warning (see docs/STAFF_ATTENDANCE.md).
-- AlterTable
ALTER TABLE "EmployeeAttendance" ADD COLUMN     "holidayOverride" BOOLEAN NOT NULL DEFAULT false;

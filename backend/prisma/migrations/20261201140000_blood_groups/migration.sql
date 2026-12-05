-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "bloodGroup" TEXT;


-- Blood groups are one of the eight ABO/Rh groups (ASCII minus). Student
-- blood groups were free text before; every existing value was empty.
ALTER TABLE "Student" DROP CONSTRAINT IF EXISTS "Student_blood_group_check";
ALTER TABLE "Student" ADD CONSTRAINT "Student_blood_group_check" CHECK (
  "bloodGroup" IS NULL OR "bloodGroup" IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'));
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_blood_group_check" CHECK (
  "bloodGroup" IS NULL OR "bloodGroup" IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'));

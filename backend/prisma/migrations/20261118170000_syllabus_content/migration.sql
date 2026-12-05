-- Syllabus management (see docs/ACADEMIC_CONTENT.md).
-- AlterTable: existing rows (if any) take the current time as updatedAt.
ALTER TABLE "Syllabus" ADD COLUMN     "createdById" UUID,
ADD COLUMN     "isPublished" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Prisma sets updatedAt itself (@updatedAt); no database default.
ALTER TABLE "Syllabus" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AddForeignKey
ALTER TABLE "Syllabus" ADD CONSTRAINT "Syllabus_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

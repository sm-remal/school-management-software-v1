-- Class notes (see docs/ACADEMIC_CONTENT.md).
-- AlterTable: existing rows (if any) take the current time as updatedAt.
ALTER TABLE "ClassNote" ADD COLUMN     "isPublished" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "linkUrl" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Prisma sets updatedAt itself (@updatedAt); no database default.
ALTER TABLE "ClassNote" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- Only web links are stored (never javascript: or data: URLs).
ALTER TABLE "ClassNote"
  ADD CONSTRAINT "ClassNote_link_url_check" CHECK ("linkUrl" IS NULL OR "linkUrl" ~* '^https?://');
ALTER TABLE "ClassNote"
  ADD CONSTRAINT "ClassNote_available_range_check" CHECK ("availableFrom" IS NULL OR "availableTo" IS NULL OR "availableFrom" <= "availableTo");

CREATE INDEX "ClassNote_sectionId_subjectId_idx" ON "ClassNote"("sectionId", "subjectId");

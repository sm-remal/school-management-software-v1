-- Notice board (see docs/NOTICE_BOARD.md).

-- Deleting a branch must never turn its notices into organization-wide ones
-- (the old SET NULL would have done exactly that).
ALTER TABLE "Notice" DROP CONSTRAINT "Notice_branchId_fkey";
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: existing rows (if any) take the current time as updatedAt.
ALTER TABLE "Notice" ADD COLUMN     "isUrgent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Prisma sets updatedAt itself (@updatedAt); no database default.
ALTER TABLE "Notice" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- A notice always has a title, a body, and at least one audience, and it
-- cannot expire before it goes live.
ALTER TABLE "Notice"
  ADD CONSTRAINT "Notice_title_check" CHECK (length(btrim("title")) > 0);
ALTER TABLE "Notice"
  ADD CONSTRAINT "Notice_body_check" CHECK (length(btrim("body")) > 0);
ALTER TABLE "Notice"
  ADD CONSTRAINT "Notice_audiences_check" CHECK (cardinality("audiences") > 0);
ALTER TABLE "Notice"
  ADD CONSTRAINT "Notice_expiry_check" CHECK ("publishAt" IS NULL OR "expiresAt" IS NULL OR "expiresAt" > "publishAt");

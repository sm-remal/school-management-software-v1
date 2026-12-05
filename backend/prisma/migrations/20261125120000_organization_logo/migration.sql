-- Organization logo (Phase 7 step 7, part 1). An admin uploads it; report
-- cards, admit cards and printed reports show it. See docs/ORGANIZATION.md.

ALTER TABLE "Organization" ADD COLUMN "logoFileId" UUID;

ALTER TABLE "Organization" ADD CONSTRAINT "Organization_logoFileId_fkey"
  FOREIGN KEY ("logoFileId") REFERENCES "StoredFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

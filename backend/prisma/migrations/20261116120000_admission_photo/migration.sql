-- Applicant photo on admission applications (see docs/FILE_STORAGE.md).
-- AlterTable
ALTER TABLE "Admission" ADD COLUMN     "photoFileId" UUID;

-- CreateIndex
CREATE INDEX "Admission_photoFileId_idx" ON "Admission"("photoFileId");

-- AddForeignKey
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_photoFileId_fkey" FOREIGN KEY ("photoFileId") REFERENCES "StoredFile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Keep the photo in the same branch as the application (database-level guard,
-- like the Student photo). Re-created with the extra StoredFile reference.
DROP TRIGGER "Admission_branch_refs_check" ON "Admission";
CREATE TRIGGER "Admission_branch_refs_check" BEFORE INSERT OR UPDATE ON "Admission"
FOR EACH ROW EXECUTE FUNCTION "assert_branch_references"('Class','appliedClassId','false','AcademicYear','academicYearId','false','Student','studentId','false','StoredFile','photoFileId','true');

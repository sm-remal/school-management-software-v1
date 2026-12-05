-- Birth registration numbers are stored encrypted; the keyed hash supports duplicate checks (see docs/FIELD_ENCRYPTION.md).
-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "birthCertificateHash" TEXT;

-- AlterTable
ALTER TABLE "Admission" ADD COLUMN     "birthCertificateHash" TEXT,
ADD COLUMN     "birthCertificateNo" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Student_branchId_birthCertificateHash_key" ON "Student"("branchId", "birthCertificateHash");

-- CreateIndex
CREATE INDEX "Admission_branchId_birthCertificateHash_idx" ON "Admission"("branchId", "birthCertificateHash");


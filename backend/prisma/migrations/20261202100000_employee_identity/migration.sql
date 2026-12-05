-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "nationalIdHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Employee_nationalIdHash_key" ON "Employee"("nationalIdHash");


-- Employee NID and bank details (docs/EMPLOYEES.md#nid-and-bank-account).
-- nationalId and bankAccountNo hold ciphertext; an NID always has its lookup
-- hash, so the unique index above catches a repeated NID.
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_national_id_hash_check"
  CHECK (("nationalId" IS NULL) = ("nationalIdHash" IS NULL));

-- Testimonial and studentship certificates (docs/CERTIFICATES.md).

-- AlterEnum
ALTER TYPE "CertificateType" ADD VALUE 'STUDENTSHIP';

-- A testimonial or studentship certificate carries an 8-letter code printed on
-- it for checking. Compared as text, since the new enum value cannot be used
-- in the same transaction it is added in.
ALTER TABLE "DocumentIssue" DROP CONSTRAINT IF EXISTS "DocumentIssue_verification_check";
ALTER TABLE "DocumentIssue"
  ADD CONSTRAINT "DocumentIssue_verification_check" CHECK (
    "type"::text NOT IN ('TESTIMONIAL', 'STUDENTSHIP')
    OR "verificationCode" ~ '^[A-Z2-9]{8}$'
  );

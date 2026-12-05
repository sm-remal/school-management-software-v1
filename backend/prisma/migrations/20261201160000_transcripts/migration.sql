-- Transcripts (docs/CERTIFICATES.md#transcript) carry an 8-letter
-- verification code like testimonials and studentship certificates.
ALTER TABLE "DocumentIssue" DROP CONSTRAINT IF EXISTS "DocumentIssue_verification_check";
ALTER TABLE "DocumentIssue"
  ADD CONSTRAINT "DocumentIssue_verification_check" CHECK (
    "type"::text NOT IN ('TESTIMONIAL', 'STUDENTSHIP', 'TRANSCRIPT')
    OR "verificationCode" ~ '^[A-Z2-9]{8}$'
  );

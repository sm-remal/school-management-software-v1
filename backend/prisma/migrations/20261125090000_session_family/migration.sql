-- Refresh-token rotation chains (security review 2026-11-24).
-- Every rotation of one login shares a familyId, so a stolen-and-reused
-- refresh token can revoke the whole chain, and familyStartedAt caps how long
-- one login can be kept alive by refreshing.

ALTER TABLE "AuthSession" ADD COLUMN "familyId" UUID;
ALTER TABLE "AuthSession" ADD COLUMN "familyStartedAt" TIMESTAMP(3);

UPDATE "AuthSession" SET "familyId" = "id", "familyStartedAt" = "createdAt";

ALTER TABLE "AuthSession" ALTER COLUMN "familyId" SET NOT NULL;
ALTER TABLE "AuthSession" ALTER COLUMN "familyStartedAt" SET NOT NULL;

CREATE INDEX "AuthSession_familyId_idx" ON "AuthSession"("familyId");

-- AlterEnum
ALTER TYPE "MessageEvent" ADD VALUE 'BULK';


-- Bulk SMS (step 12c, docs/SMS.md#bulk-sms): messages written by hand to many
-- people, grouped in a MessageCampaign.

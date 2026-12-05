-- CreateEnum
CREATE TYPE "MessageEvent" AS ENUM ('ABSENCE', 'DUES_REMINDER', 'FEE_RECEIPT', 'RESULT_PUBLISHED', 'LEAVE_DECISION', 'NOTICE', 'SUBSTITUTE', 'TEST');

-- AlterTable
ALTER TABLE "MessageTemplate" ADD COLUMN     "event" "MessageEvent";

-- AlterTable
ALTER TABLE "OutboundMessage" ADD COLUMN     "event" "MessageEvent";


-- ---------------------------------------------------------------------------
-- SMS step 12a (docs/SMS.md).

-- One global template per event and channel.
CREATE UNIQUE INDEX "MessageTemplate_global_event_key"
  ON "MessageTemplate" ("event", "channel")
  WHERE "branchId" IS NULL AND "event" IS NOT NULL;

-- The log page filters by branch, event and status.
CREATE INDEX "OutboundMessage_branchId_event_status_idx"
  ON "OutboundMessage" ("branchId", "event", "status");

-- A message is tried at most three times.
ALTER TABLE "OutboundMessage" ADD CONSTRAINT "OutboundMessage_attempts_check"
  CHECK ("attempts" >= 0 AND "attempts" <= 3);

-- The seven automatic messages, in English, all switched off until an SMS
-- provider is chosen. {words} in braces are filled in when a message is made.
INSERT INTO "MessageTemplate" ("id", "branchId", "channel", "event", "name", "body", "isActive")
VALUES
  (gen_random_uuid(), NULL, 'SMS', 'ABSENCE', 'Student absent',
   '{schoolName}: {studentName} (Class {className}, Roll {roll}) was absent today, {date}. Please contact the school if this is unexpected.', false),
  (gen_random_uuid(), NULL, 'SMS', 'DUES_REMINDER', 'Fee dues reminder',
   '{schoolName}: Dear guardian, {studentName} has unpaid fees of Tk {amount} as of {date}. Please pay at your earliest. Thank you.', false),
  (gen_random_uuid(), NULL, 'SMS', 'FEE_RECEIPT', 'Fee received',
   '{schoolName}: Received Tk {amount} for {studentName} on {date}, receipt {receiptNo}. Thank you.', false),
  (gen_random_uuid(), NULL, 'SMS', 'RESULT_PUBLISHED', 'Result published',
   '{schoolName}: The result of {examName} for {studentName} is published. GPA {gpa}. Please collect the report card from the school.', false),
  (gen_random_uuid(), NULL, 'SMS', 'LEAVE_DECISION', 'Leave decision',
   '{schoolName}: Your {leaveType} from {fromDate} to {toDate} has been {decision}.', false),
  (gen_random_uuid(), NULL, 'SMS', 'NOTICE', 'New notice',
   '{schoolName}: {noticeTitle}. Please see the notice board for details.', false),
  (gen_random_uuid(), NULL, 'SMS', 'SUBSTITUTE', 'Substitute class',
   '{schoolName}: Please take the substitute class on {date}, period {period}: {className}, {subject}.', false);

// SMS step 12a: templates and the SMS log. The server checks every rule;
// these helpers only shape the screen. See docs/SMS.md.

type MessageEvent =
  | "ABSENCE"
  | "DUES_REMINDER"
  | "FEE_RECEIPT"
  | "RESULT_PUBLISHED"
  | "LEAVE_DECISION"
  | "NOTICE"
  | "SUBSTITUTE"
  | "TEST"
  | "BULK";

type MessageStatus = "QUEUED" | "PROCESSING" | "SENT" | "DELIVERED" | "FAILED" | "CANCELLED";

type SmsParts = Readonly<{ characters: number; parts: number; unicode: boolean }>;

type SmsTemplate = SmsParts &
  Readonly<{
    id: string;
    event: Exclude<MessageEvent, "TEST" | "BULK">;
    name: string;
    body: string;
    isActive: boolean;
    placeholders: readonly string[];
  }>;

type SmsMessage = SmsParts &
  Readonly<{
    id: string;
    branchId: string | null;
    event: MessageEvent | null;
    recipientType: string;
    recipient: string;
    body: string;
    status: MessageStatus;
    provider: string | null;
    attempts: number;
    scheduledAt: string | null;
    sentAt: string | null;
    lastError: string | null;
    createdAt: string;
    createdByName: string | null;
  }>;

type SmsPage = Readonly<{ items: readonly SmsMessage[]; total: number; page: number; pageSize: number }>;

type SmsStatus = Readonly<{
  provider: string;
  sending: boolean;
  quietHours: string;
  quietNow: boolean;
  counts: Readonly<Partial<Record<MessageStatus, number>>>;
}>;

type SmsFilters = Readonly<{
  status: MessageStatus | "";
  event: MessageEvent | "";
  from: string;
  to: string;
  search: string;
  page: number;
}>;

const eventLabels: Readonly<Record<MessageEvent, string>> = {
  ABSENCE: "Student absent",
  DUES_REMINDER: "Fee dues reminder",
  FEE_RECEIPT: "Fee received",
  RESULT_PUBLISHED: "Result published",
  LEAVE_DECISION: "Leave decision",
  NOTICE: "New notice",
  SUBSTITUTE: "Substitute class",
  TEST: "Test",
  BULK: "Bulk SMS",
};

// When each automatic message goes out (step 12b wires them).
const eventHints: Readonly<Record<Exclude<MessageEvent, "TEST" | "BULK">, string>> = {
  ABSENCE: "To the main guardian, 30 minutes after attendance is saved, if the student is still absent.",
  DUES_REMINDER: "To the main guardian, when the office presses Send reminder on the dues list.",
  FEE_RECEIPT: "To the main guardian, when a fee payment is received.",
  RESULT_PUBLISHED: "To the main guardian, when an exam or annual result is published.",
  LEAVE_DECISION: "To the employee, when their leave is approved or rejected.",
  NOTICE: "To the notice's audience, when Also send SMS is ticked on publishing.",
  SUBSTITUTE: "To the substitute teacher, when a substitute class is given.",
};

const statusLabels: Readonly<Record<MessageStatus, string>> = {
  QUEUED: "Waiting",
  PROCESSING: "Sending",
  SENT: "Sent",
  DELIVERED: "Delivered",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

// The same count as the server: plain English fits 160 characters in one
// part and 153 per part after that; Bangla and other text 70, then 67.
const smsParts = (text: string): SmsParts => {
  const unicode = !/^[\n\r\x20-\x7E]*$/.test(text);
  const characters = [...text].length;
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const parts = characters === 0 ? 0 : characters <= single ? 1 : Math.ceil(characters / multi);
  return { characters, parts, unicode };
};

const partsText = (parts: SmsParts): string =>
  `${parts.characters} characters · ${parts.parts} SMS${parts.unicode ? " (Bangla/Unicode)" : ""}`;

// The {words} of a text the template does not offer.
const unknownWords = (body: string, allowed: readonly string[]): string[] => {
  const known = new Set(allowed);
  return [...new Set([...body.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? ""))].filter(
    (name) => !known.has(name),
  );
};

// "1 number", "2 numbers"; "1 person", "2 people".
const counted = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

// True when a text says something beyond the {words} that are filled in.
const hasOwnWords = (body: string): boolean => /[\p{L}\p{N}]/u.test(body.replace(/\{\w+\}/g, ""));

// Messages still waiting or being sent.
const waitingOf = (counts: Readonly<Partial<Record<MessageStatus, number>>>): number =>
  (counts.QUEUED ?? 0) + (counts.PROCESSING ?? 0);

export { counted, eventHints, eventLabels, hasOwnWords, partsText, smsParts, statusLabels, unknownWords, waitingOf };
export type { MessageEvent, MessageStatus, SmsFilters, SmsMessage, SmsPage, SmsParts, SmsStatus, SmsTemplate };

import type { MessageEvent } from "./sms.interface";

// SMS step 12a: the pure rules behind the SMS module. See docs/SMS.md.

// No message leaves between 21:00 and 08:00, Asia/Dhaka (UTC+6 all year).
const QUIET_FROM_HOUR = 21;
const QUIET_UNTIL_HOUR = 8;
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// A message is tried three times: at once, after 5 minutes, after 30 more.
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [5 * 60 * 1000, 30 * 60 * 1000] as const;

// A message held by the worker longer than this is taken to be stuck (the
// server stopped while sending) and is queued again.
const STALE_AFTER_MS = 10 * 60 * 1000;

const dhakaHour = (now: Date): number => new Date(now.getTime() + DHAKA_OFFSET_MS).getUTCHours();

const inQuietHours = (now: Date): boolean => {
  const hour = dhakaHour(now);
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
};

// When a message made now may be sent: now, or 08:00 Dhaka next.
const nextSendTime = (now: Date): Date => {
  if (!inQuietHours(now)) return now;
  const local = new Date(now.getTime() + DHAKA_OFFSET_MS);
  const morning = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate(),
    QUIET_UNTIL_HOUR,
  );
  const sendLocal = local.getUTCHours() >= QUIET_FROM_HOUR ? morning + 24 * HOUR_MS : morning;
  return new Date(sendLocal - DHAKA_OFFSET_MS);
};

const retryDelay = (attempts: number): number | null =>
  attempts >= MAX_ATTEMPTS ? null : (RETRY_DELAYS_MS[attempts - 1] ?? null);

// A Bangladeshi mobile number as 8801XXXXXXXXX, or null. Spaces, dashes,
// dots and brackets are ignored; 01…, 8801… and +8801… are accepted.
const normalizeMobile = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  const digits = raw.trim().replace(/[\s\-().]/g, "");
  if (/^\+?8801[3-9]\d{8}$/.test(digits)) return digits.replace(/^\+/, "");
  if (/^01[3-9]\d{8}$/.test(digits)) return `88${digits}`;
  return null;
};

// The words each event's template may use. Every template may also use
// {schoolName} and {branchName}.
const commonPlaceholders = ["schoolName", "branchName"] as const;
const placeholders: Readonly<Record<MessageEvent, readonly string[]>> = {
  ABSENCE: ["studentName", "className", "sectionName", "roll", "date"],
  DUES_REMINDER: ["studentName", "className", "amount", "date"],
  FEE_RECEIPT: ["studentName", "amount", "receiptNo", "date"],
  RESULT_PUBLISHED: ["studentName", "className", "examName", "gpa", "grade"],
  LEAVE_DECISION: ["employeeName", "leaveType", "fromDate", "toDate", "decision"],
  NOTICE: ["noticeTitle"],
  SUBSTITUTE: ["teacherName", "date", "period", "className", "subject"],
  TEST: [],
  BULK: [],
};

const allowedPlaceholders = (event: MessageEvent): readonly string[] => [
  ...commonPlaceholders,
  ...placeholders[event],
];

// The {words} in a text that the event does not know.
const unknownPlaceholders = (event: MessageEvent, body: string): string[] => {
  const allowed = new Set(allowedPlaceholders(event));
  const found = [...body.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? "");
  return [...new Set(found.filter((name) => !allowed.has(name)))];
};

// Fills {words}; a missing value becomes empty, and runs of spaces close up.
const renderTemplate = (
  body: string,
  values: Readonly<Record<string, string | number | null | undefined>>,
): string =>
  body
    .replace(/\{(\w+)\}/g, (_match, name: string) => {
      const value = values[name];
      return value === null || value === undefined ? "" : String(value);
    })
    .replace(/[ \t]{2,}/g, " ")
    .trim();

// How long a text is in SMS parts. Plain English (GSM-7) fits 160 characters
// in one part and 153 per part after that; anything else (Bangla, emoji)
// is Unicode: 70, then 67.
const smsParts = (
  text: string,
): Readonly<{ characters: number; parts: number; unicode: boolean }> => {
  const unicode = !/^[\n\r\x20-\x7E]*$/.test(text);
  const characters = [...text].length;
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const parts = characters === 0 ? 0 : characters <= single ? 1 : Math.ceil(characters / multi);
  return { characters, parts, unicode };
};

export {
  allowedPlaceholders,
  inQuietHours,
  MAX_ATTEMPTS,
  nextSendTime,
  normalizeMobile,
  QUIET_FROM_HOUR,
  QUIET_UNTIL_HOUR,
  renderTemplate,
  retryDelay,
  smsParts,
  STALE_AFTER_MS,
  unknownPlaceholders,
};

// Pure holiday rules, shared by the holiday API and attendance.
//
// Client decisions (2026-11-17):
// - The holiday calendar is organization-wide (one list for every branch).
// - Every Friday is a weekly holiday.

import type { Audience, HolidayReason, HolidayRule, WeekdayName } from "./holiday.interface";

const weekdayNames: readonly WeekdayName[] = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

const WEEKLY_HOLIDAYS: readonly WeekdayName[] = ["FRIDAY"];

// Dates are calendar days stored as UTC midnight (Prisma @db.Date).
const weekdayOf = (date: Date): WeekdayName => weekdayNames[date.getUTCDay()] as WeekdayName;

const monthDay = (date: Date): number => (date.getUTCMonth() + 1) * 100 + date.getUTCDate();

const appliesTo = (rule: HolidayRule, audience: Audience): boolean =>
  audience === "students"
    ? rule.appliesToStudents
    : audience === "teachers"
      ? rule.appliesToTeachers
      : rule.appliesToStaff;

// A one-off holiday covers its date range. A recurring holiday (21 February,
// 16 December, …) covers the same month/day range every year from its first
// year on, including ranges that run over New Year.
const covers = (rule: HolidayRule, date: Date): boolean => {
  if (!rule.isRecurring) {
    return rule.startDate.getTime() <= date.getTime() && date.getTime() <= rule.endDate.getTime();
  }
  if (date.getUTCFullYear() < rule.startDate.getUTCFullYear()) return false;
  const day = monthDay(date);
  const start = monthDay(rule.startDate);
  const end = monthDay(rule.endDate);
  return start <= end ? start <= day && day <= end : day >= start || day <= end;
};

const holidayReasons = (
  date: Date,
  rules: readonly HolidayRule[],
  audience: Audience,
  weeklyHolidays: readonly WeekdayName[] = WEEKLY_HOLIDAYS,
): HolidayReason[] => {
  const reasons: HolidayReason[] = [];
  const weekday = weekdayOf(date);
  if (weeklyHolidays.includes(weekday)) {
    reasons.push({ type: "WEEKLY", weekday });
  }
  for (const rule of rules) {
    if (appliesTo(rule, audience) && covers(rule, date)) {
      reasons.push({ type: "HOLIDAY", holidayId: rule.id, title: rule.title });
    }
  }
  return reasons;
};

// Other modules import these types from here; they are defined in holiday.interface.ts.
export type { Audience, HolidayReason, HolidayRule, WeekdayName };
export { covers, holidayReasons, WEEKLY_HOLIDAYS, weekdayOf };

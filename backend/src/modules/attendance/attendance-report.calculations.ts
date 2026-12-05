import type {
  DayMark,
  DayStatus,
  ReportDay,
  StudentInput,
  StudentSummary,
} from "./attendance.interface";

// Pure attendance report arithmetic (no database). See docs/ATTENDANCE.md,
// "Reports".
//
// Definitions:
// - A school day is a date that is not a weekly or calendar holiday for
//   students. A student's school days are those inside their enrollment.
// - Attendance % = (Present + Late) ÷ (Present + Late + Absent). Leave and
//   unmarked days are left out, so an approved leave or a teacher who forgot
//   to mark does not lower a student's percentage.
// - Days with no record that fall inside an approved leave count as leave.
// - An absence streak counts consecutive Absent school days. Leave ends a
//   streak; unmarked days are skipped (they neither count nor break it).

const enrolledOn = (input: StudentInput, date: string) =>
  date >= input.enrolledFrom && (input.enrolledTo === null || date <= input.enrolledTo);

const percentageOf = (present: number, late: number, absent: number): number | null => {
  const marked = present + late + absent;
  return marked === 0 ? null : Math.round(((present + late) / marked) * 1000) / 10;
};

const summarizeStudent = (days: readonly ReportDay[], input: StudentInput): StudentSummary => {
  const marks: DayMark[] = [];
  let present = 0;
  let late = 0;
  let absent = 0;
  let leave = 0;
  let unmarked = 0;
  let schoolDays = 0;
  let streak = 0;
  let longest = 0;

  for (const day of days) {
    if (!enrolledOn(input, day.date)) {
      marks.push("NOT_ENROLLED");
      continue;
    }
    const recorded = input.records.get(day.date);
    if (!day.isSchoolDay) {
      // A record on a holiday (make-up class, confirmed by the teacher) is shown but not counted.
      marks.push(recorded ? (recorded as DayStatus) : "HOLIDAY");
      continue;
    }
    schoolDays += 1;
    if (recorded === "PRESENT" || recorded === "HALF_DAY") {
      present += 1;
      streak = 0;
      marks.push(recorded);
    } else if (recorded === "LATE") {
      late += 1;
      streak = 0;
      marks.push("LATE");
    } else if (recorded === "ABSENT") {
      absent += 1;
      streak += 1;
      longest = Math.max(longest, streak);
      marks.push("ABSENT");
    } else if (recorded === "LEAVE") {
      leave += 1;
      streak = 0;
      marks.push("LEAVE");
    } else if (input.leaveDates.has(day.date)) {
      leave += 1;
      streak = 0;
      marks.push("APPROVED_LEAVE");
    } else {
      unmarked += 1;
      marks.push("UNMARKED");
    }
  }

  return {
    marks,
    schoolDays,
    present,
    late,
    absent,
    leave,
    unmarked,
    percentage: percentageOf(present, late, absent),
    longestAbsentStreak: longest,
    currentAbsentStreak: streak,
  };
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar dates from..to inclusive as YYYY-MM-DD (dates are UTC midnight).
const datesBetween = (from: Date, to: Date): Date[] => {
  const dates: Date[] = [];
  for (let time = from.getTime(); time <= to.getTime(); time += DAY_MS) dates.push(new Date(time));
  return dates;
};

const dateKey = (date: Date): string => date.toISOString().slice(0, 10);

export { dateKey, datesBetween, percentageOf, summarizeStudent };

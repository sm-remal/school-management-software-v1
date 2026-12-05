type DayMark =
  | "PRESENT"
  | "LATE"
  | "ABSENT"
  | "LEAVE"
  | "HALF_DAY"
  | "APPROVED_LEAVE"
  | "UNMARKED"
  | "HOLIDAY"
  | "NOT_ENROLLED";

type Counts = Readonly<{
  schoolDays: number;
  present: number;
  late: number;
  absent: number;
  leave: number;
  unmarked: number;
  percentage: number | null;
  longestAbsentStreak: number;
  currentAbsentStreak: number;
}>;

type ReportDay = Readonly<{ date: string; weekday: number; isSchoolDay: boolean; holiday: string | null }>;

type MonthlyReport = Readonly<{
  section: Readonly<{ id: string; name: string; className: string; academicYear: string }>;
  month: string;
  from: string;
  to: string;
  days: readonly ReportDay[];
  schoolDays: number;
  students: readonly (Counts &
    Readonly<{
      studentId: string;
      studentNumber: string;
      fullName: string;
      rollNumber: string | null;
      marks: readonly DayMark[];
    }>)[];
  totals: Readonly<{
    present: number;
    late: number;
    absent: number;
    leave: number;
    unmarked: number;
    percentage: number | null;
  }>;
}>;

type AlertReason = "ABSENT_STREAK" | "LOW_ATTENDANCE";

type AlertsReport = Readonly<{
  from: string;
  to: string;
  minStreak: number;
  belowPercent: number;
  students: readonly Readonly<{
    studentId: string;
    studentNumber: string;
    fullName: string;
    phone: string | null;
    className: string;
    sectionId: string | null;
    sectionName: string | null;
    rollNumber: string | null;
    reasons: readonly AlertReason[];
    currentAbsentStreak: number;
    percentage: number | null;
    present: number;
    late: number;
    absent: number;
    leave: number;
  }>[];
}>;

type StudentAttendanceReport = Readonly<{
  student: Readonly<{ id: string; studentNumber: string; fullName: string }>;
  years: readonly Readonly<{ id: string; name: string }>[];
  academicYear: Readonly<{ id: string; name: string }> | null;
  placement?: Readonly<{ className: string; sectionName: string | null; rollNumber: string | null }> | null;
  from?: string;
  to?: string;
  months: readonly (Omit<Counts, never> & Readonly<{ month: string }>)[];
  totals: Counts | null;
}>;

// Short code shown in the grid cell, and its colour.
const markStyles: Readonly<Record<DayMark, { code: string; label: string; className: string }>> = {
  PRESENT: { code: "P", label: "Present", className: "text-green-700" },
  HALF_DAY: { code: "½", label: "Half day", className: "text-green-700" },
  LATE: { code: "L", label: "Late", className: "text-amber-600" },
  ABSENT: { code: "A", label: "Absent", className: "bg-red-50 font-semibold text-red-700" },
  LEAVE: { code: "Lv", label: "Leave", className: "text-blue-700" },
  APPROVED_LEAVE: { code: "Lv", label: "Approved leave (not marked)", className: "text-blue-700 italic" },
  UNMARKED: { code: "·", label: "Not marked", className: "text-muted-foreground" },
  HOLIDAY: { code: "", label: "Holiday", className: "bg-muted" },
  NOT_ENROLLED: { code: "—", label: "Not enrolled", className: "text-muted-foreground" },
};

const formatPercentage = (value: number | null): string => (value === null ? "—" : `${value}%`);

// CSV for Excel: UTF-8 with a BOM so Bangla names open correctly; every cell
// quoted; cells that look like formulas are prefixed so Excel does not run them.
const csvCell = (value: string | number | null): string => {
  const text = value === null ? "" : String(value);
  // Leading spaces/newlines and full-width signs are also caught, since some
  // spreadsheet apps still treat " =1+1" or "＝1+1" as a formula.
  const safe = /^[\s]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

const monthlyReportCsv = (report: MonthlyReport): string => {
  const header = [
    "Roll",
    "Student ID",
    "Name",
    ...report.days.map((day) => day.date.slice(8)),
    "School days",
    "Present",
    "Late",
    "Absent",
    "Leave",
    "Not marked",
    "Attendance %",
  ];
  const rows = report.students.map((student) => [
    student.rollNumber,
    student.studentNumber,
    student.fullName,
    ...student.marks.map((mark) => (mark === "HOLIDAY" ? "H" : markStyles[mark].code)),
    student.schoolDays,
    student.present,
    student.late,
    student.absent,
    student.leave,
    student.unmarked,
    student.percentage,
  ]);
  const title = [`${report.section.className} - Section ${report.section.name} (${report.section.academicYear}), ${report.from} to ${report.to}`];
  return `﻿${[title, header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
};

export { csvCell, formatPercentage, markStyles, monthlyReportCsv };
export type { AlertReason, AlertsReport, Counts, DayMark, MonthlyReport, ReportDay, StudentAttendanceReport };

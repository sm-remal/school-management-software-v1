// Student attendance (6.4) and attendance report types.
// See docs/ATTENDANCE.md.

// Statuses in the requirements (README §4.1). HALF_DAY exists in the schema but
// is not offered until the client asks for it.
const attendanceStatuses = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const;
type AttendanceStatus = (typeof attendanceStatuses)[number];

type SectionContext = Readonly<{
  id: string;
  branchId: string;
  name: string;
  status: string;
  className: string;
  academicYear: Readonly<{ name: string; status: string; startDate: Date; endDate: Date }>;
}>;

type RosterEntry = Readonly<{
  studentId: string;
  enrollmentId: string;
  studentNumber: string;
  fullName: string;
  rollNumber: string | null;
}>;

type ExistingRecord = Readonly<{
  studentId: string;
  status: string;
  remarks: string | null;
  holidayOverride: boolean;
  recordedByName: string | null;
  createdAt: Date;
}>;

type ApprovedLeave = Readonly<{ requestId: string; studentId: string; reason: string }>;

type SaveEntry = Readonly<{
  studentId: string;
  enrollmentId: string;
  status: AttendanceStatus;
  remarks: string | null;
}>;

type AttendanceRepository = Readonly<{
  findSection(sectionId: string): Promise<SectionContext | null>;
  // Students actively enrolled in the section on the date.
  findRoster(sectionId: string, date: Date): Promise<readonly RosterEntry[]>;
  findRecords(studentIds: readonly string[], date: Date): Promise<readonly ExistingRecord[]>;
  // Approved student leave covering the date (see docs/STUDENT_LEAVE.md).
  findApprovedLeaves(studentIds: readonly string[], date: Date): Promise<readonly ApprovedLeave[]>;
  saveSheet(
    branchId: string,
    date: Date,
    entries: readonly SaveEntry[],
    recordedById: string | null,
    holidayOverride: boolean,
  ): Promise<void>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

// ------------------------------------------------------------------ reports

type ReportEnrollment = Readonly<{
  studentId: string;
  studentNumber: string;
  fullName: string;
  phone: string | null;
  rollNumber: string | null;
  startDate: Date;
  endDate: Date | null;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
}>;

type AttendanceRow = Readonly<{ studentId: string; date: Date; status: string }>;
type LeaveRange = Readonly<{ studentId: string; fromDate: Date; toDate: Date }>;

type ReportStudent = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  fullName: string;
}>;

type ReportYear = Readonly<{ id: string; name: string; startDate: Date; endDate: Date }>;

type AttendanceReportRepository = Readonly<{
  findSection(sectionId: string): Promise<SectionContext | null>;
  // Enrollments in the section that overlap the range, any status.
  sectionEnrollments(sectionId: string, from: Date, to: Date): Promise<readonly ReportEnrollment[]>;
  // Active enrollments of active students in the branch on the date.
  branchEnrollments(
    branchId: string,
    date: Date,
    filters: Readonly<{ classId?: string | undefined; sectionId?: string | undefined }>,
  ): Promise<readonly ReportEnrollment[]>;
  records(studentIds: readonly string[], from: Date, to: Date): Promise<readonly AttendanceRow[]>;
  approvedLeaves(
    studentIds: readonly string[],
    from: Date,
    to: Date,
  ): Promise<readonly LeaveRange[]>;
  findStudent(studentId: string): Promise<ReportStudent | null>;
  // The student's enrollments, newest first, with their academic year.
  studentEnrollments(
    studentId: string,
  ): Promise<readonly (ReportEnrollment & { year: ReportYear })[]>;
}>;

// Report arithmetic (attendance-report.calculations.ts).

type DayStatus = "PRESENT" | "LATE" | "ABSENT" | "LEAVE" | "HALF_DAY";

// What the report shows for one student on one day.
type DayMark = DayStatus | "APPROVED_LEAVE" | "UNMARKED" | "HOLIDAY" | "NOT_ENROLLED";

type ReportDay = Readonly<{ date: string; isSchoolDay: boolean }>;

type StudentInput = Readonly<{
  enrolledFrom: string; // YYYY-MM-DD, inclusive
  enrolledTo: string | null; // inclusive; null = still enrolled
  records: ReadonlyMap<string, string>; // date → status
  leaveDates: ReadonlySet<string>; // dates covered by approved leave
}>;

type StudentSummary = Readonly<{
  marks: readonly DayMark[];
  schoolDays: number;
  present: number;
  late: number;
  absent: number;
  leave: number; // recorded Leave + unmarked days inside approved leave
  unmarked: number;
  percentage: number | null; // one decimal place; null when nothing is marked
  longestAbsentStreak: number;
  currentAbsentStreak: number; // streak still running at the last school day
}>;

export type {
  ApprovedLeave,
  AttendanceReportRepository,
  AttendanceRepository,
  AttendanceRow,
  AttendanceStatus,
  AuditContext,
  DayMark,
  DayStatus,
  ExistingRecord,
  LeaveRange,
  ReportDay,
  ReportEnrollment,
  ReportStudent,
  ReportYear,
  RosterEntry,
  SaveEntry,
  SectionContext,
  StudentInput,
  StudentSummary,
};
export { attendanceStatuses };

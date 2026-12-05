// Mirrors GET /api/v1/dashboard/summary (docs/DASHBOARD.md). A card is null
// when the viewer lacks that card's permission for the selected branch(es).

type AttendanceCounts = Readonly<{
  present: number;
  late: number;
  absent: number;
  leave: number;
  unmarked: number;
  percentage: number | null;
}>;

type StudentAttendanceCounts = AttendanceCounts &
  Readonly<{ enrolled: number; sections: number; sectionsMarked: number }>;

type StaffAttendanceCounts = AttendanceCounts & Readonly<{ total: number }>;

type HolidayFlag = Readonly<{ isHoliday: boolean; holidays: readonly string[] }>;

type UpcomingHoliday = Readonly<{
  holidayId: string;
  title: string;
  startDate: string;
  endDate: string;
  days: number;
  appliesToStudents: boolean;
  appliesToTeachers: boolean;
  appliesToStaff: boolean;
}>;

// A live notice; branch null = for all branches.
type RecentNotice = Readonly<{
  id: string;
  branch: Readonly<{ id: string; name: string | null }> | null;
  type: string;
  title: string;
  isPinned: boolean;
  isUrgent: boolean;
  publishOn: string | null;
  hasFile: boolean;
}>;

// Money is in taka.
type FeeCard = Readonly<{
  todayAmount: number;
  todayReceipts: number;
  monthAmount: number;
  due: number;
  dueStudents: number;
  overdue: number;
}>;

type UpcomingExam = Readonly<{
  examId: string;
  branchId: string;
  branchName: string;
  name: string;
  className: string;
  startDate: string;
}>;

type ExamCard = Readonly<{
  ongoing: number;
  resultPending: number;
  marksPending: number;
  upcomingDays: number;
  upcoming: readonly UpcomingExam[];
}>;

type PayrollRunSummary = Readonly<{
  periodYear: number;
  periodMonth: number;
  status: string;
  totalNet: number;
  employeeCount: number;
  paid: number;
}>;

type PayrollCard = Readonly<{
  branches: readonly Readonly<{ branchId: string; branchName: string; run: PayrollRunSummary | null }>[];
}>;

// Cash and bank today and this month's income and expense, in the fiscal
// year that holds today (null without one); drafts of any year.
type AccountFigures = Readonly<{
  fiscalYear: string | null;
  cash: number | null;
  bank: number | null;
  monthIncome: number | null;
  monthExpense: number | null;
  draftVouchers: number;
}>;

type AccountsCard = Readonly<{
  branches: readonly (AccountFigures & Readonly<{ branchId: string; branchName: string }>)[];
  totals: Readonly<{ cash: number; bank: number; monthIncome: number; monthExpense: number; draftVouchers: number }>;
}>;

type DashboardCards = Readonly<{
  fees?: FeeCard | null;
  accounts?: AccountsCard | null;
  exams?: ExamCard | null;
  payroll?: PayrollCard | null;
  students: Readonly<{ active: number }> | null;
  employees: Readonly<{ teachers: number; staff: number; total: number }> | null;
  academics: Readonly<{ classes: number; sections: number }> | null;
  studentAttendance: (HolidayFlag & StudentAttendanceCounts) | null;
  staffAttendance: (HolidayFlag & StaffAttendanceCounts) | null;
  pendingApprovals: Readonly<{
    admissions: number | null;
    staffLeave: number | null;
    studentLeave: number | null;
    total: number;
  }> | null;
  absenceAlerts: Readonly<{
    minStreak: number;
    belowPercent: number;
    students: number;
    absentStreak: number;
    lowAttendance: number;
  }> | null;
  upcomingHolidays: Readonly<{ from: string; to: string; items: readonly UpcomingHoliday[] }> | null;
  notices: Readonly<{ items: readonly RecentNotice[] }> | null;
}>;

type DashboardBranchRow = Readonly<{
  branch: Readonly<{ id: string; code: string; name: string; isHeadOffice: boolean }>;
  students: number | null;
  teachers: number | null;
  staff: number | null;
  studentAttendance: StudentAttendanceCounts | null;
  staffAttendance: StaffAttendanceCounts | null;
  pendingApprovals: number | null;
  absenceAlerts: number | null;
  feesToday?: number | null;
  feesDue?: number | null;
  // A payroll status, "NONE" without a run, or null without access.
  payrollStatus?: string | null;
  // Cash and bank together; null without access or without a fiscal year today.
  cashAndBank?: number | null;
  draftVouchers?: number | null;
}>;

type DashboardSummary = Readonly<{
  date: string;
  scope:
    | Readonly<{
        kind: "branch";
        branch: Readonly<{ id: string; code: string; name: string; isHeadOffice: boolean; status: string }>;
      }>
    | Readonly<{ kind: "all"; branchCount: number }>;
  cards: DashboardCards;
  branches: readonly DashboardBranchRow[] | null;
}>;

const takaText = (value: number | null | undefined): string =>
  value === null || value === undefined
    ? "—"
    : `৳ ${value.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

const payrollStatusLabels: Readonly<Record<string, string>> = {
  NONE: "Not started",
  DRAFT: "Draft",
  CALCULATED: "Calculated",
  SUBMITTED: "Submitted",
  APPROVED: "Approved",
  FINALIZED: "Finalized",
  PAID: "Paid",
};

const monthName = (year: number, month: number): string =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );

export { monthName, payrollStatusLabels, takaText };
export type {
  AccountsCard,
  DashboardBranchRow,
  DashboardCards,
  DashboardSummary,
  ExamCard,
  FeeCard,
  PayrollCard,
  PayrollRunSummary,
  UpcomingExam,
  RecentNotice,
  StaffAttendanceCounts,
  StudentAttendanceCounts,
  UpcomingHoliday,
};

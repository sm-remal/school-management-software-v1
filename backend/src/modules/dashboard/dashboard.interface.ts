// Dashboard (13.2 + 13.3) types. See docs/DASHBOARD.md.

type DashboardBranch = Readonly<{
  id: string;
  code: string;
  name: string;
  isHeadOffice: boolean;
  status: string;
}>;

type AttendanceCounts = Readonly<{
  present: number;
  late: number;
  absent: number;
  leave: number;
}>;

type StudentDay = AttendanceCounts &
  Readonly<{ enrolled: number; sections: number; sectionsMarked: number }>;

type StaffDay = AttendanceCounts & Readonly<{ total: number; unmarked: number }>;

type AlertCounts = Readonly<{ students: number; absentStreak: number; lowAttendance: number }>;

// Money is in taka, as numbers with two decimals.
type FeeFigures = Readonly<{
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
  name: string;
  className: string;
  startDate: string;
}>;

type ExamFigures = Readonly<{
  ongoing: number;
  // Exams that have ended without published results.
  resultPending: number;
  // Started exams that still have marks not locked.
  marksPending: number;
  upcoming: readonly UpcomingExam[];
}>;

type PayrollFigures = Readonly<{
  periodYear: number;
  periodMonth: number;
  status: string;
  totalNet: number;
  employeeCount: number;
  // Payroll items with a completed salary payment.
  paid: number;
}>;

// Accounts card (general accounting). Cash and bank are balances today in the
// fiscal year that holds today; income and expense are this month's posted
// movements. Null without such a fiscal year.
type AccountFigures = Readonly<{
  fiscalYear: string | null;
  cash: number | null;
  bank: number | null;
  monthIncome: number | null;
  monthExpense: number | null;
  // Draft vouchers of any year, waiting to be posted.
  draftVouchers: number;
}>;

type DashboardRepository = Readonly<{
  findBranch(branchId: string): Promise<DashboardBranch | null>;
  activeBranches(): Promise<readonly DashboardBranch[]>;
  activeStudents(branchIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  activeEmployees(
    branchIds: readonly string[],
  ): Promise<ReadonlyMap<string, Readonly<{ teachers: number; staff: number }>>>;
  // Active classes, and active sections of the current academic year.
  academicCounts(
    branchIds: readonly string[],
  ): Promise<ReadonlyMap<string, Readonly<{ classes: number; sections: number }>>>;
  // Students actively enrolled in a section on the date and their saved records.
  studentAttendance(
    branchIds: readonly string[],
    date: Date,
  ): Promise<ReadonlyMap<string, StudentDay>>;
  pendingAdmissions(branchIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  pendingStaffLeave(branchIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  pendingStudentLeave(branchIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  // Collections today and this month (completed receipts) and dues of live
  // bills; `date` is the Asia/Dhaka day.
  feeFigures(branchIds: readonly string[], date: Date): Promise<ReadonlyMap<string, FeeFigures>>;
  examFigures(
    branchIds: readonly string[],
    date: Date,
    upcomingDays: number,
  ): Promise<ReadonlyMap<string, ExamFigures>>;
  // The current month's payroll run, or the latest one; none without runs.
  payrollFigures(
    branchIds: readonly string[],
    date: Date,
  ): Promise<ReadonlyMap<string, PayrollFigures>>;
  accountFigures(
    branchIds: readonly string[],
    date: Date,
  ): Promise<ReadonlyMap<string, AccountFigures>>;
}>;

type DashboardTarget = Readonly<{ kind: "branch"; branchId: string }> | Readonly<{ kind: "all" }>;

export type {
  AccountFigures,
  AlertCounts,
  AttendanceCounts,
  DashboardBranch,
  DashboardRepository,
  DashboardTarget,
  ExamFigures,
  FeeFigures,
  PayrollFigures,
  StaffDay,
  StudentDay,
  UpcomingExam,
};

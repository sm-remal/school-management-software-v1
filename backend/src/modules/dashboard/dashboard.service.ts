import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { toDateText } from "../../utility/fieldSchemas";
import { datesBetween, percentageOf } from "../attendance/attendance-report.calculations";
import { attendanceReportService } from "../attendance/attendance-report.service";
import { covers, type HolidayRule, holidayReasons } from "../holidays/holiday.calendar";
import { prismaHolidayRepository } from "../holidays/holiday.service";
import type { BoardTarget } from "../notices/notice.interface";
import { noticeService } from "../notices/notice.service";
import { type BranchScope, findBranchScopes } from "../roles-permissions/branch-access.repository";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import { staffAttendanceService } from "../staff-attendance/staff-attendance.service";
import type {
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
} from "./dashboard.interface";

// Read-only summary cards for one branch or for every active branch.
// Every card is shown only for the branches where the viewer holds that
// card's own permission. See docs/DASHBOARD.md.

const branchSelect = {
  id: true,
  code: true,
  name: true,
  isHeadOffice: true,
  status: true,
} as const;

const countMap = (rows: readonly { branchId: string; _count: { _all: number } }[]) =>
  new Map(rows.map((row) => [row.branchId, row._count._all]));

const prismaDashboardRepository: DashboardRepository = {
  findBranch: (branchId) =>
    prisma.branch.findUnique({ where: { id: branchId }, select: branchSelect }),
  activeBranches: () =>
    prisma.branch.findMany({
      where: { status: "ACTIVE" },
      select: branchSelect,
      orderBy: [{ isHeadOffice: "desc" }, { name: "asc" }],
    }),
  async activeStudents(branchIds) {
    const rows = await prisma.student.groupBy({
      by: ["branchId"],
      where: { branchId: { in: [...branchIds] }, status: "ACTIVE" },
      _count: { _all: true },
    });
    return countMap(rows);
  },
  async activeEmployees(branchIds) {
    const rows = await prisma.employee.groupBy({
      by: ["branchId", "employeeType"],
      where: { branchId: { in: [...branchIds] }, status: "ACTIVE" },
      _count: { _all: true },
    });
    const result = new Map<string, { teachers: number; staff: number }>();
    for (const row of rows) {
      const entry = result.get(row.branchId) ?? { teachers: 0, staff: 0 };
      if (row.employeeType === "TEACHER") entry.teachers += row._count._all;
      else entry.staff += row._count._all;
      result.set(row.branchId, entry);
    }
    return result;
  },
  async academicCounts(branchIds) {
    const [classes, sections] = await Promise.all([
      prisma.class.groupBy({
        by: ["branchId"],
        where: { branchId: { in: [...branchIds] }, status: "ACTIVE" },
        _count: { _all: true },
      }),
      prisma.section.groupBy({
        by: ["branchId"],
        where: {
          branchId: { in: [...branchIds] },
          status: "ACTIVE",
          academicYear: { isCurrent: true, status: "ACTIVE" },
        },
        _count: { _all: true },
      }),
    ]);
    const classMap = countMap(classes);
    const sectionMap = countMap(sections);
    return new Map(
      branchIds.map((branchId) => [
        branchId,
        { classes: classMap.get(branchId) ?? 0, sections: sectionMap.get(branchId) ?? 0 },
      ]),
    );
  },
  async studentAttendance(branchIds, date) {
    // Same roster rule as the attendance reports (active enrollment in a
    // section on the date, active student).
    const [enrollments, records] = await Promise.all([
      prisma.enrollment.findMany({
        where: {
          branchId: { in: [...branchIds] },
          status: "ACTIVE",
          sectionId: { not: null },
          startDate: { lte: date },
          OR: [{ endDate: null }, { endDate: { gte: date } }],
          student: { status: "ACTIVE" },
        },
        select: { branchId: true, studentId: true, sectionId: true },
      }),
      prisma.studentAttendance.findMany({
        where: { branchId: { in: [...branchIds] }, date },
        select: { studentId: true, status: true },
      }),
    ]);
    const statusOf = new Map(records.map((record) => [record.studentId, record.status]));
    const result = new Map<string, StudentDay>();
    for (const branchId of branchIds) {
      const own = enrollments.filter((enrollment) => enrollment.branchId === branchId);
      const statuses = own.flatMap((enrollment) => {
        const status = statusOf.get(enrollment.studentId);
        return status ? [status] : [];
      });
      const sections = new Set(own.map((enrollment) => enrollment.sectionId));
      const marked = new Set(
        own
          .filter((enrollment) => statusOf.has(enrollment.studentId))
          .map((enrollment) => enrollment.sectionId),
      );
      result.set(branchId, {
        enrolled: own.length,
        sections: sections.size,
        sectionsMarked: marked.size,
        ...countStatuses(statuses),
      });
    }
    return result;
  },
  async pendingAdmissions(branchIds) {
    const rows = await prisma.admission.groupBy({
      by: ["branchId"],
      where: { branchId: { in: [...branchIds] }, status: "SUBMITTED" },
      _count: { _all: true },
    });
    return countMap(rows);
  },
  async pendingStaffLeave(branchIds) {
    const rows = await prisma.leaveRequest.groupBy({
      by: ["branchId"],
      where: { branchId: { in: [...branchIds] }, status: "PENDING" },
      _count: { _all: true },
    });
    return countMap(rows);
  },
  async pendingStudentLeave(branchIds) {
    const rows = await prisma.studentLeave.groupBy({
      by: ["branchId"],
      where: { branchId: { in: [...branchIds] }, status: "PENDING" },
      _count: { _all: true },
    });
    return countMap(rows);
  },
  async feeFigures(branchIds, date) {
    const ids = [...branchIds];
    // `date` is the Dhaka day at UTC midnight; payments are instants.
    const dayStart = new Date(date.getTime() - DHAKA_OFFSET_MS);
    const dayEnd = new Date(dayStart.getTime() + DAY_MS);
    const monthStart = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) - DHAKA_OFFSET_MS,
    );
    const paid = { branchId: { in: ids }, status: "COMPLETED" as const };
    // Live bills with money due: not draft, cancelled or paid.
    const live = {
      branchId: { in: ids },
      status: { in: ["ISSUED" as const, "PARTIALLY_PAID" as const, "OVERDUE" as const] },
      balance: { gt: 0 },
    };
    const [today, month, dues, overdue, students] = await Promise.all([
      prisma.feePayment.groupBy({
        by: ["branchId"],
        where: { ...paid, paidAt: { gte: dayStart, lt: dayEnd } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      prisma.feePayment.groupBy({
        by: ["branchId"],
        where: { ...paid, paidAt: { gte: monthStart, lt: dayEnd } },
        _sum: { amount: true },
      }),
      prisma.feeInvoice.groupBy({ by: ["branchId"], where: live, _sum: { balance: true } }),
      prisma.feeInvoice.groupBy({
        by: ["branchId"],
        where: { ...live, dueDate: { lt: date } },
        _sum: { balance: true },
      }),
      prisma.feeInvoice.groupBy({ by: ["branchId", "studentId"], where: live }),
    ]);
    const amountOf = (
      rows: readonly { branchId: string; _sum: Record<string, unknown> }[],
      branchId: string,
      field: string,
    ) => money(rows.find((row) => row.branchId === branchId)?._sum[field]);
    return new Map(
      ids.map((branchId) => [
        branchId,
        {
          todayAmount: amountOf(today, branchId, "amount"),
          todayReceipts: today.find((row) => row.branchId === branchId)?._count._all ?? 0,
          monthAmount: amountOf(month, branchId, "amount"),
          due: amountOf(dues, branchId, "balance"),
          dueStudents: students.filter((row) => row.branchId === branchId).length,
          overdue: amountOf(overdue, branchId, "balance"),
        },
      ]),
    );
  },
  async examFigures(branchIds, date, upcomingDays) {
    const ids = [...branchIds];
    const until = new Date(date.getTime() + upcomingDays * DAY_MS);
    // Exams of the current academic year with a date, not cancelled.
    const exams = await prisma.exam.findMany({
      where: {
        branchId: { in: ids },
        status: { not: "CANCELLED" },
        startDate: { not: null, lte: until },
        academicYear: { isCurrent: true },
      },
      select: {
        id: true,
        branchId: true,
        name: true,
        status: true,
        startDate: true,
        endDate: true,
        class: { select: { name: true } },
      },
      orderBy: { startDate: "asc" },
    });
    const lastDay = (exam: (typeof exams)[number]) => exam.endDate ?? exam.startDate ?? date;
    const started = exams.filter(
      (exam) => exam.startDate !== null && exam.startDate <= date && exam.status !== "PUBLISHED",
    );
    const unlocked = started.length
      ? await prisma.studentMark.groupBy({
          by: ["examId"],
          where: { examId: { in: started.map((exam) => exam.id) }, status: { not: "LOCKED" } },
        })
      : [];
    const unlockedIds = new Set(unlocked.map((row) => row.examId));
    return new Map(
      ids.map((branchId) => {
        const own = exams.filter((exam) => exam.branchId === branchId);
        return [
          branchId,
          {
            ongoing: own.filter(
              (exam) => exam.startDate !== null && exam.startDate <= date && lastDay(exam) >= date,
            ).length,
            resultPending: own.filter((exam) => lastDay(exam) < date && exam.status !== "PUBLISHED")
              .length,
            marksPending: own.filter((exam) => unlockedIds.has(exam.id)).length,
            upcoming: own
              .filter((exam) => exam.startDate !== null && exam.startDate > date)
              .slice(0, UPCOMING_EXAM_LIMIT)
              .map((exam) => ({
                examId: exam.id,
                branchId,
                name: exam.name,
                className: exam.class.name,
                startDate: toDateText(exam.startDate) ?? "",
              })),
          },
        ];
      }),
    );
  },
  async payrollFigures(branchIds, date) {
    const ids = [...branchIds];
    const runs = await prisma.payrollRun.findMany({
      where: { branchId: { in: ids }, status: { not: "CANCELLED" } },
      select: {
        id: true,
        branchId: true,
        periodYear: true,
        periodMonth: true,
        status: true,
        totalNet: true,
        employeeCount: true,
      },
      orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
    });
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth() + 1;
    // This month's run, otherwise the latest.
    const chosen = ids.flatMap((branchId) => {
      const own = runs.filter((run) => run.branchId === branchId);
      const run =
        own.find((entry) => entry.periodYear === year && entry.periodMonth === month) ?? own[0];
      return run ? [run] : [];
    });
    const payments = chosen.length
      ? await prisma.salaryPayment.findMany({
          where: {
            status: "COMPLETED",
            payrollItem: { payrollRunId: { in: chosen.map((run) => run.id) } },
          },
          select: { payrollItemId: true, payrollItem: { select: { payrollRunId: true } } },
          distinct: ["payrollItemId"],
        })
      : [];
    return new Map(
      chosen.map((run) => [
        run.branchId,
        {
          periodYear: run.periodYear,
          periodMonth: run.periodMonth,
          status: run.status,
          totalNet: money(run.totalNet),
          employeeCount: run.employeeCount,
          paid: payments.filter((payment) => payment.payrollItem.payrollRunId === run.id).length,
        },
      ]),
    );
  },
  async accountFigures(branchIds, date) {
    const ids = [...branchIds];
    const counted = { in: ["POSTED", "REVERSED"] as ("POSTED" | "REVERSED")[] };
    const [years, accounts, drafts] = await Promise.all([
      prisma.fiscalYear.findMany({
        where: { branchId: { in: ids }, startDate: { lte: date }, endDate: { gte: date } },
        select: { id: true, branchId: true, name: true, startDate: true },
      }),
      prisma.account.findMany({
        where: {
          branchId: { in: ids },
          isControlAccount: false,
          OR: [
            { accountType: { in: ["CASH", "BANK"] } },
            { nature: { in: ["INCOME", "EXPENSE"] } },
          ],
        },
        select: { id: true, accountType: true, nature: true },
      }),
      prisma.voucher.groupBy({
        by: ["branchId"],
        where: { branchId: { in: ids }, status: "DRAFT" },
        _count: { _all: true },
      }),
    ]);
    const kindOf = new Map(
      accounts.map((account) => [
        account.id,
        account.accountType === "CASH" || account.accountType === "BANK"
          ? account.accountType
          : account.nature === "INCOME" || account.nature === "EXPENSE"
            ? account.nature
            : null,
      ]),
    );
    const cashIds = accounts
      .filter((account) => account.accountType === "CASH" || account.accountType === "BANK")
      .map((account) => account.id);
    const monthStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    const paisa = (value: unknown) => Math.round(Number(String(value ?? 0)) * 100);

    const perYear = await Promise.all(
      years.map(async (year) => {
        const from = year.startDate > monthStart ? year.startDate : monthStart;
        const [openings, yearMoves, monthMoves] = await Promise.all([
          prisma.openingBalance.findMany({
            where: { fiscalYearId: year.id, accountId: { in: cashIds } },
            select: { accountId: true, debit: true, credit: true },
          }),
          prisma.voucherLine.groupBy({
            by: ["accountId"],
            where: {
              accountId: { in: cashIds },
              voucher: {
                branchId: year.branchId,
                status: counted,
                date: { gte: year.startDate, lte: date },
              },
            },
            _sum: { debit: true, credit: true },
          }),
          prisma.voucherLine.groupBy({
            by: ["accountId"],
            where: {
              voucher: { branchId: year.branchId, status: counted, date: { gte: from, lte: date } },
            },
            _sum: { debit: true, credit: true },
          }),
        ]);
        let cash = 0;
        let bank = 0;
        const addBalance = (accountId: string, value: number) => {
          if (kindOf.get(accountId) === "CASH") cash += value;
          if (kindOf.get(accountId) === "BANK") bank += value;
        };
        for (const row of openings) addBalance(row.accountId, paisa(row.debit) - paisa(row.credit));
        for (const row of yearMoves)
          addBalance(row.accountId, paisa(row._sum.debit) - paisa(row._sum.credit));
        let income = 0;
        let expense = 0;
        for (const row of monthMoves) {
          const net = paisa(row._sum.debit) - paisa(row._sum.credit);
          if (kindOf.get(row.accountId) === "INCOME") income -= net;
          if (kindOf.get(row.accountId) === "EXPENSE") expense += net;
        }
        return [
          year.branchId,
          {
            name: year.name,
            cash: cash / 100,
            bank: bank / 100,
            income: income / 100,
            expense: expense / 100,
          },
        ] as const;
      }),
    );
    const byBranch = new Map(perYear);
    const draftCount = new Map(drafts.map((row) => [row.branchId, row._count._all]));
    return new Map(
      ids.map((branchId) => {
        const figures = byBranch.get(branchId);
        return [
          branchId,
          {
            fiscalYear: figures?.name ?? null,
            cash: figures?.cash ?? null,
            bank: figures?.bank ?? null,
            monthIncome: figures?.income ?? null,
            monthExpense: figures?.expense ?? null,
            draftVouchers: draftCount.get(branchId) ?? 0,
          },
        ];
      }),
    );
  },
};

const DAY_MS = 24 * 60 * 60 * 1000;
// Asia/Dhaka is UTC+6 all year.
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const UPCOMING_EXAM_DAYS = 14;
const UPCOMING_EXAM_LIMIT = 5;

// A Decimal (or nothing) as taka with two decimals.
const money = (value: unknown): number =>
  value === null || value === undefined ? 0 : Math.round(Number(String(value)) * 100) / 100;

const countStatuses = (statuses: readonly string[]): AttendanceCounts => ({
  present: statuses.filter((status) => status === "PRESENT").length,
  late: statuses.filter((status) => status === "LATE").length,
  absent: statuses.filter((status) => status === "ABSENT").length,
  leave: statuses.filter((status) => status === "LEAVE").length,
});

// Same thresholds as the default absence-alert report.
const ALERT_MIN_STREAK = 3;
const ALERT_BELOW_PERCENT = 75;
const UPCOMING_HOLIDAY_DAYS = 30;
const UPCOMING_HOLIDAY_LIMIT = 6;

// The permission behind each card (see docs/DASHBOARD.md).
const cardPermissions: readonly PermissionCode[] = [
  "students.read",
  "employees.read",
  "academic-setup.read",
  "attendance.read",
  "staff-attendance.read",
  "admissions.approve",
  "leave.approve",
  "student-leave.approve",
  "calendar.read",
  "notices.read",
  "fees.read",
  "exams.read",
  "payroll.read",
  "accounting.read",
];

const RECENT_NOTICE_LIMIT = 5;

type RecentNotices = (
  target: BoardTarget,
  limit: number,
) => Promise<Awaited<ReturnType<typeof noticeService.board>>>;

const dhakaToday = (): Date =>
  new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date())}T00:00:00.000Z`,
  );

const addDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

const sum = <T>(rows: readonly T[], pick: (row: T) => number): number =>
  rows.reduce((total, row) => total + pick(row), 0);

const branchNotFound = () =>
  new AppError(404, "The requested branch was not found", { code: "BRANCH_NOT_FOUND" });

type DashboardServiceOptions = Readonly<{
  repository?: DashboardRepository;
  scopesFor?: (
    actorId: string,
    permissions: readonly PermissionCode[],
  ) => Promise<ReadonlyMap<PermissionCode, BranchScope>>;
  holidayRules?: (from: Date, to: Date) => Promise<readonly HolidayRule[]>;
  staffDay?: (branchId: string, date: Date) => Promise<StaffDay>;
  absenceAlerts?: (branchId: string) => Promise<AlertCounts>;
  recentNotices?: RecentNotices;
  today?: () => Date;
}>;

const createDashboardService = (options: DashboardServiceOptions = {}) => {
  const repository = options.repository ?? prismaDashboardRepository;
  const scopesFor = options.scopesFor ?? findBranchScopes;
  const holidayRules =
    options.holidayRules ??
    ((from: Date, to: Date) => prismaHolidayRepository.findActiveCandidates(from, to));
  const staffDay =
    options.staffDay ??
    (async (branchId: string, date: Date): Promise<StaffDay> => {
      const { summary } = await staffAttendanceService.getSheet(branchId, date);
      return summary;
    });
  const absenceAlerts =
    options.absenceAlerts ??
    (async (branchId: string): Promise<AlertCounts> => {
      const { students } = await attendanceReportService.alerts(branchId, {
        minStreak: ALERT_MIN_STREAK,
        belowPercent: ALERT_BELOW_PERCENT,
      });
      return {
        students: students.length,
        absentStreak: students.filter((row) => row.reasons.includes("ABSENT_STREAK")).length,
        lowAttendance: students.filter((row) => row.reasons.includes("LOW_ATTENDANCE")).length,
      };
    });
  const today = options.today ?? dhakaToday;
  const recentNotices = options.recentNotices ?? noticeService.board;

  // Organization-wide holidays starting within the next 30 days (weekly
  // Fridays are left out), with each holiday's dates inside the window.
  const upcomingHolidays = async (from: Date) => {
    const to = addDays(from, UPCOMING_HOLIDAY_DAYS);
    const rules = await holidayRules(from, to);
    const found = new Map<string, { rule: HolidayRule; first: Date; last: Date }>();
    for (const date of datesBetween(from, to)) {
      for (const rule of rules) {
        if (!covers(rule, date)) continue;
        const entry = found.get(rule.id);
        if (entry) entry.last = date;
        else found.set(rule.id, { rule, first: date, last: date });
      }
    }
    const items = [...found.values()]
      .sort((left, right) => left.first.getTime() - right.first.getTime())
      .slice(0, UPCOMING_HOLIDAY_LIMIT)
      .map(({ rule, first, last }) => ({
        holidayId: rule.id,
        title: rule.title,
        startDate: toDateText(first),
        endDate: toDateText(last),
        days: datesBetween(first, last).length,
        appliesToStudents: rule.appliesToStudents,
        appliesToTeachers: rule.appliesToTeachers,
        appliesToStaff: rule.appliesToStaff,
      }));
    return { from: toDateText(from), to: toDateText(to), items };
  };

  const holidayNames = (reasons: ReturnType<typeof holidayReasons>) =>
    reasons.map((reason) => (reason.type === "WEEKLY" ? "Weekly holiday" : reason.title));

  const summary = async (actorId: string, target: DashboardTarget) => {
    // The branches and the viewer's scopes are independent: load them together.
    const [branchRows, scopes] = await Promise.all([
      target.kind === "branch"
        ? repository.findBranch(target.branchId).then((branch) => [branch])
        : repository.activeBranches(),
      scopesFor(actorId, cardPermissions),
    ]);
    const branches = branchRows.filter((branch): branch is DashboardBranch => branch !== null);
    if (target.kind === "branch" && branches.length === 0) throw branchNotFound();
    const branchIds = branches.map((branch) => branch.id);
    const date = today();
    // Branches of the view where the viewer holds the permission.
    const allowedFor = (permission: PermissionCode): readonly string[] => {
      const scope = scopes.get(permission);
      if (!scope) return [];
      return scope.kind === "all"
        ? branchIds
        : branchIds.filter((branchId) => scope.branchIds.includes(branchId));
    };

    const studentBranches = allowedFor("students.read");
    const employeeBranches = allowedFor("employees.read");
    const academicBranches = allowedFor("academic-setup.read");
    const attendanceBranches = allowedFor("attendance.read");
    const staffBranches = allowedFor("staff-attendance.read");
    const admissionBranches = allowedFor("admissions.approve");
    const leaveBranches = allowedFor("leave.approve");
    const studentLeaveBranches = allowedFor("student-leave.approve");
    const feeBranches = allowedFor("fees.read");
    const examBranches = allowedFor("exams.read");
    const payrollBranches = allowedFor("payroll.read");
    const accountBranches = allowedFor("accounting.read");
    // The holiday calendar is organization-wide: any active grant shows it.
    const calendarScope = scopes.get("calendar.read");
    const canSeeCalendar =
      calendarScope !== undefined &&
      (calendarScope.kind === "all" || calendarScope.branchIds.length > 0);
    // Live notices of the shown branches plus organization-wide ones. A viewer
    // with organization-wide access in the all-branches view sees every branch.
    const noticeBranches = allowedFor("notices.read");
    const noticeTarget: BoardTarget =
      target.kind === "all" && scopes.get("notices.read")?.kind === "all" ? "all" : noticeBranches;

    const none = <T>() => Promise.resolve(new Map<string, T>() as ReadonlyMap<string, T>);
    const perBranch = async <T>(
      ids: readonly string[],
      load: (branchId: string) => Promise<T>,
    ): Promise<ReadonlyMap<string, T>> =>
      new Map(await Promise.all(ids.map(async (id) => [id, await load(id)] as const)));

    const [
      students,
      employees,
      academics,
      studentDays,
      staffDays,
      admissions,
      staffLeave,
      studentLeave,
      alerts,
      todayRules,
      holidays,
      notices,
      fees,
      exams,
      payrolls,
      accountsFigures,
    ] = await Promise.all([
      studentBranches.length ? repository.activeStudents(studentBranches) : none<number>(),
      employeeBranches.length
        ? repository.activeEmployees(employeeBranches)
        : none<{ teachers: number; staff: number }>(),
      academicBranches.length
        ? repository.academicCounts(academicBranches)
        : none<{ classes: number; sections: number }>(),
      attendanceBranches.length
        ? repository.studentAttendance(attendanceBranches, date)
        : none<StudentDay>(),
      perBranch(staffBranches, (branchId) => staffDay(branchId, date)),
      admissionBranches.length ? repository.pendingAdmissions(admissionBranches) : none<number>(),
      leaveBranches.length ? repository.pendingStaffLeave(leaveBranches) : none<number>(),
      studentLeaveBranches.length
        ? repository.pendingStudentLeave(studentLeaveBranches)
        : none<number>(),
      perBranch(attendanceBranches, absenceAlerts),
      attendanceBranches.length || staffBranches.length
        ? holidayRules(date, date)
        : Promise.resolve([] as readonly HolidayRule[]),
      canSeeCalendar ? upcomingHolidays(date) : Promise.resolve(null),
      noticeBranches.length
        ? recentNotices(noticeTarget, RECENT_NOTICE_LIMIT)
        : Promise.resolve(null),
      feeBranches.length ? repository.feeFigures(feeBranches, date) : none<FeeFigures>(),
      examBranches.length
        ? repository.examFigures(examBranches, date, UPCOMING_EXAM_DAYS)
        : none<ExamFigures>(),
      payrollBranches.length
        ? repository.payrollFigures(payrollBranches, date)
        : none<PayrollFigures>(),
      accountBranches.length
        ? repository.accountFigures(accountBranches, date)
        : none<AccountFigures>(),
    ]);

    const valuesOf = <T>(ids: readonly string[], map: ReadonlyMap<string, T>, empty: T): T[] =>
      ids.map((id) => map.get(id) ?? empty);

    const studentReasons = holidayReasons(date, todayRules, "students");
    const teacherReasons = holidayReasons(date, todayRules, "teachers");
    const staffReasons = holidayReasons(date, todayRules, "staff");

    const emptyStudentDay: StudentDay = {
      enrolled: 0,
      sections: 0,
      sectionsMarked: 0,
      present: 0,
      late: 0,
      absent: 0,
      leave: 0,
    };
    const emptyStaffDay: StaffDay = {
      total: 0,
      unmarked: 0,
      present: 0,
      late: 0,
      absent: 0,
      leave: 0,
    };
    const emptyAlerts: AlertCounts = { students: 0, absentStreak: 0, lowAttendance: 0 };

    const studentAttendanceCard = (ids: readonly string[]) => {
      const rows = valuesOf(ids, studentDays, emptyStudentDay);
      const present = sum(rows, (row) => row.present);
      const late = sum(rows, (row) => row.late);
      const absent = sum(rows, (row) => row.absent);
      const leave = sum(rows, (row) => row.leave);
      const enrolled = sum(rows, (row) => row.enrolled);
      return {
        enrolled,
        present,
        late,
        absent,
        leave,
        unmarked: enrolled - present - late - absent - leave,
        percentage: percentageOf(present, late, absent),
        sections: sum(rows, (row) => row.sections),
        sectionsMarked: sum(rows, (row) => row.sectionsMarked),
      };
    };

    const staffAttendanceCard = (ids: readonly string[]) => {
      const rows = valuesOf(ids, staffDays, emptyStaffDay);
      const present = sum(rows, (row) => row.present);
      const late = sum(rows, (row) => row.late);
      const absent = sum(rows, (row) => row.absent);
      return {
        total: sum(rows, (row) => row.total),
        present,
        late,
        absent,
        leave: sum(rows, (row) => row.leave),
        unmarked: sum(rows, (row) => row.unmarked),
        percentage: percentageOf(present, late, absent),
      };
    };

    const pendingOf = (
      ids: readonly string[],
      allowed: readonly string[],
      map: ReadonlyMap<string, number>,
    ) =>
      allowed.length === 0
        ? null
        : sum(
            ids.filter((id) => allowed.includes(id)),
            (id) => map.get(id) ?? 0,
          );

    const pendingCard = (ids: readonly string[]) => {
      const admissionCount = pendingOf(ids, admissionBranches, admissions);
      const staffLeaveCount = pendingOf(ids, leaveBranches, staffLeave);
      const studentLeaveCount = pendingOf(ids, studentLeaveBranches, studentLeave);
      return {
        admissions: admissionCount,
        staffLeave: staffLeaveCount,
        studentLeave: studentLeaveCount,
        total: (admissionCount ?? 0) + (staffLeaveCount ?? 0) + (studentLeaveCount ?? 0),
      };
    };
    const hasPending =
      admissionBranches.length + leaveBranches.length + studentLeaveBranches.length > 0;

    const alertCard = (ids: readonly string[]) => {
      const rows = valuesOf(ids, alerts, emptyAlerts);
      return {
        students: sum(rows, (row) => row.students),
        absentStreak: sum(rows, (row) => row.absentStreak),
        lowAttendance: sum(rows, (row) => row.lowAttendance),
      };
    };

    const emptyFees: FeeFigures = {
      todayAmount: 0,
      todayReceipts: 0,
      monthAmount: 0,
      due: 0,
      dueStudents: 0,
      overdue: 0,
    };
    const emptyExams: ExamFigures = { ongoing: 0, resultPending: 0, marksPending: 0, upcoming: [] };
    const roundMoney = (value: number) => Math.round(value * 100) / 100;
    const nameOf = (branchId: string) =>
      branches.find((branch) => branch.id === branchId)?.name ?? "";

    const feeCard = (ids: readonly string[]) => {
      const rows = valuesOf(ids, fees, emptyFees);
      return {
        todayAmount: roundMoney(sum(rows, (row) => row.todayAmount)),
        todayReceipts: sum(rows, (row) => row.todayReceipts),
        monthAmount: roundMoney(sum(rows, (row) => row.monthAmount)),
        due: roundMoney(sum(rows, (row) => row.due)),
        dueStudents: sum(rows, (row) => row.dueStudents),
        overdue: roundMoney(sum(rows, (row) => row.overdue)),
      };
    };

    const examCard = (ids: readonly string[]) => {
      const rows = valuesOf(ids, exams, emptyExams);
      return {
        ongoing: sum(rows, (row) => row.ongoing),
        resultPending: sum(rows, (row) => row.resultPending),
        marksPending: sum(rows, (row) => row.marksPending),
        upcomingDays: UPCOMING_EXAM_DAYS,
        upcoming: rows
          .flatMap((row) => row.upcoming)
          .sort((left, right) => left.startDate.localeCompare(right.startDate))
          .slice(0, UPCOMING_EXAM_LIMIT)
          .map((exam) => ({ ...exam, branchName: nameOf(exam.branchId) })),
      };
    };

    // Payroll runs differ per branch, so each branch is listed.
    const payrollCard = (ids: readonly string[]) => ({
      branches: ids.map((branchId) => ({
        branchId,
        branchName: nameOf(branchId),
        run: payrolls.get(branchId) ?? null,
      })),
    });

    // Fiscal years differ per branch, so each branch is listed, with totals
    // over the branches that have a fiscal year today.
    const accountCard = (ids: readonly string[]) => {
      const rows = ids.map((branchId) => ({
        branchId,
        branchName: nameOf(branchId),
        ...(accountsFigures.get(branchId) ?? {
          fiscalYear: null,
          cash: null,
          bank: null,
          monthIncome: null,
          monthExpense: null,
          draftVouchers: 0,
        }),
      }));
      const total = (pick: (row: (typeof rows)[number]) => number | null) =>
        roundMoney(sum(rows, (row) => pick(row) ?? 0));
      return {
        branches: rows,
        totals: {
          cash: total((row) => row.cash),
          bank: total((row) => row.bank),
          monthIncome: total((row) => row.monthIncome),
          monthExpense: total((row) => row.monthExpense),
          draftVouchers: sum(rows, (row) => row.draftVouchers),
        },
      };
    };

    const cards = {
      fees: feeBranches.length ? feeCard(feeBranches) : null,
      accounts: accountBranches.length ? accountCard(accountBranches) : null,
      exams: examBranches.length ? examCard(examBranches) : null,
      payroll: payrollBranches.length ? payrollCard(payrollBranches) : null,
      students: studentBranches.length
        ? { active: sum(valuesOf(studentBranches, students, 0), (value) => value) }
        : null,
      employees: employeeBranches.length
        ? (() => {
            const rows = valuesOf(employeeBranches, employees, { teachers: 0, staff: 0 });
            const teachers = sum(rows, (row) => row.teachers);
            const staff = sum(rows, (row) => row.staff);
            return { teachers, staff, total: teachers + staff };
          })()
        : null,
      academics: academicBranches.length
        ? (() => {
            const rows = valuesOf(academicBranches, academics, { classes: 0, sections: 0 });
            return {
              classes: sum(rows, (row) => row.classes),
              sections: sum(rows, (row) => row.sections),
            };
          })()
        : null,
      studentAttendance: attendanceBranches.length
        ? {
            isHoliday: studentReasons.length > 0,
            holidays: holidayNames(studentReasons),
            ...studentAttendanceCard(attendanceBranches),
          }
        : null,
      staffAttendance: staffBranches.length
        ? {
            isHoliday: teacherReasons.length > 0 || staffReasons.length > 0,
            holidays: [...new Set(holidayNames([...teacherReasons, ...staffReasons]))],
            ...staffAttendanceCard(staffBranches),
          }
        : null,
      pendingApprovals: hasPending ? pendingCard(branchIds) : null,
      absenceAlerts: attendanceBranches.length
        ? {
            minStreak: ALERT_MIN_STREAK,
            belowPercent: ALERT_BELOW_PERCENT,
            ...alertCard(attendanceBranches),
          }
        : null,
      upcomingHolidays: holidays,
      notices: notices ? { items: notices } : null,
    };

    // Branch comparison for the organization-wide view; a cell is null when
    // the viewer lacks that card's permission for the branch.
    const comparison =
      target.kind === "all"
        ? branches.map((branch) => {
            const has = (allowed: readonly string[]) => allowed.includes(branch.id);
            const one = [branch.id];
            return {
              branch: {
                id: branch.id,
                code: branch.code,
                name: branch.name,
                isHeadOffice: branch.isHeadOffice,
              },
              students: has(studentBranches) ? (students.get(branch.id) ?? 0) : null,
              teachers: has(employeeBranches) ? (employees.get(branch.id)?.teachers ?? 0) : null,
              staff: has(employeeBranches) ? (employees.get(branch.id)?.staff ?? 0) : null,
              studentAttendance: has(attendanceBranches) ? studentAttendanceCard(one) : null,
              staffAttendance: has(staffBranches) ? staffAttendanceCard(one) : null,
              pendingApprovals: hasPending ? pendingCard(one).total : null,
              absenceAlerts: has(attendanceBranches) ? alertCard(one).students : null,
              feesToday: has(feeBranches) ? feeCard(one).todayAmount : null,
              feesDue: has(feeBranches) ? feeCard(one).due : null,
              payrollStatus: has(payrollBranches)
                ? (payrolls.get(branch.id)?.status ?? "NONE")
                : null,
              cashAndBank: has(accountBranches)
                ? (() => {
                    const figures = accountsFigures.get(branch.id);
                    return figures?.cash === null || figures?.cash === undefined
                      ? null
                      : roundMoney(figures.cash + (figures.bank ?? 0));
                  })()
                : null,
              draftVouchers: has(accountBranches)
                ? (accountsFigures.get(branch.id)?.draftVouchers ?? 0)
                : null,
            };
          })
        : null;

    const [first] = branches;
    return {
      date: toDateText(date),
      scope:
        target.kind === "branch" && first
          ? {
              kind: "branch" as const,
              branch: {
                id: first.id,
                code: first.code,
                name: first.name,
                isHeadOffice: first.isHeadOffice,
                status: first.status,
              },
            }
          : { kind: "all" as const, branchCount: branches.length },
      cards,
      branches: comparison,
    };
  };

  return { summary };
};

const dashboardService = createDashboardService();

export type { DashboardServiceOptions };
export { createDashboardService, dashboardService, prismaDashboardRepository };

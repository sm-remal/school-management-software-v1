import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { leaveService } from "../leave/leave.service";
import type {
  AuditContext,
  LeaveApplication,
  MeRepository,
  MyEmployee,
  MyRoutine,
} from "./me.interface";

// Staff self-service (docs/MY_WORK.md). Everything is limited to the employee
// linked to the signed-in user; the leave rules are the leave module's own.

const DAY_MS = 86_400_000;
const isoDate = (value: Date): string => value.toISOString().slice(0, 10);
const utcDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

const periodSelect = { periodNo: true, name: true, startTime: true, endTime: true } as const;
const placeSelect = {
  room: true,
  period: { select: periodSelect },
  section: { select: { name: true, class: { select: { name: true } } } },
  subject: { select: { name: true, code: true } },
} as const;

const prismaMeRepository: MeRepository = {
  async findEmployee(userId) {
    const row = await prisma.employee.findUnique({
      where: { userId },
      select: {
        id: true,
        branchId: true,
        employeeNo: true,
        fullName: true,
        employeeType: true,
        status: true,
        branch: { select: { name: true } },
        designation: { select: { name: true } },
      },
    });
    if (row?.status !== "ACTIVE") return null;
    return {
      id: row.id,
      branchId: row.branchId,
      branchName: row.branch.name,
      employeeNo: row.employeeNo,
      fullName: row.fullName,
      employeeType: row.employeeType as MyEmployee["employeeType"],
      designationName: row.designation?.name ?? null,
    };
  },
  currentYear: (branchId) =>
    prisma.academicYear.findFirst({
      where: { branchId, isCurrent: true },
      select: { id: true, name: true },
    }),
  async findRoutine(branchId, academicYearId, employeeId) {
    const rows = await prisma.classRoutine.findMany({
      where: { branchId, academicYearId, teacherEmployeeId: employeeId, substituteDate: null },
      select: { dayOfWeek: true, ...placeSelect },
      orderBy: [{ dayOfWeek: "asc" }, { period: { periodNo: "asc" } }],
    });
    return rows.map((row) => ({
      dayOfWeek: row.dayOfWeek,
      periodNo: row.period.periodNo,
      periodName: row.period.name,
      startTime: row.period.startTime,
      endTime: row.period.endTime,
      className: row.section.class.name,
      sectionName: row.section.name,
      subjectName: row.subject.name,
      subjectCode: row.subject.code,
      room: row.room,
    }));
  },
  async findSubstitutes(branchId, employeeId, from, to) {
    const rows = await prisma.classRoutine.findMany({
      where: {
        branchId,
        substituteDate: { gte: from, lte: to },
        OR: [{ teacherEmployeeId: employeeId }, { substituteForEmployeeId: employeeId }],
      },
      select: {
        substituteDate: true,
        teacherEmployeeId: true,
        teacher: { select: { fullName: true } },
        substituteFor: { select: { fullName: true } },
        ...placeSelect,
      },
      orderBy: [{ substituteDate: "asc" }, { period: { periodNo: "asc" } }],
    });
    return rows.map((row) => {
      const covering = row.teacherEmployeeId === employeeId;
      return {
        date: row.substituteDate ? isoDate(row.substituteDate) : "",
        role: covering ? ("COVERING" as const) : ("COVERED" as const),
        periodNo: row.period.periodNo,
        periodName: row.period.name,
        startTime: row.period.startTime,
        endTime: row.period.endTime,
        className: row.section.class.name,
        sectionName: row.section.name,
        subjectName: row.subject.name,
        room: row.room,
        otherTeacherName: covering
          ? (row.substituteFor?.fullName ?? null)
          : (row.teacher?.fullName ?? null),
      };
    });
  },
};

// ----------------------------------------------------------------- errors

const notLinked = () =>
  new AppError(403, "Your account is not linked to an active employee. Ask an administrator.", {
    code: "ME_NOT_AN_EMPLOYEE",
  });

// ---------------------------------------------------------------- service

type LeaveDependency = Pick<
  typeof leaveService,
  "cancelRequest" | "createRequest" | "getBalances" | "listRequests" | "previewDays"
>;

type MeServiceOptions = Readonly<{
  repository?: MeRepository;
  leave?: LeaveDependency;
  today?: () => string;
}>;

const createMeService = (options: MeServiceOptions = {}) => {
  const repository = options.repository ?? prismaMeRepository;
  const leave = options.leave ?? leaveService;
  const today =
    options.today ??
    (() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()));

  const employee = (userId: string) => repository.findEmployee(userId);

  const requireEmployee = async (userId: string): Promise<MyEmployee> => {
    const found = await repository.findEmployee(userId);
    if (!found) throw notLinked();
    return found;
  };

  // Balances by leave type and the applications of one year.
  const leaveOverview = async (userId: string, year: number) => {
    const me = await requireEmployee(userId);
    const [balances, requests] = await Promise.all([
      leave.getBalances(me.branchId, year),
      leave.listRequests(me.branchId, { employeeId: me.id, year }),
    ]);
    const mine = balances.employees.find((row) => row.employeeId === me.id);
    return {
      employee: me,
      year,
      leaveTypes: balances.leaveTypes,
      balances: mine?.balances ?? [],
      requests,
    };
  };

  const previewLeave = async (userId: string, fromDate: Date, toDate: Date) => {
    const me = await requireEmployee(userId);
    return leave.previewDays(me.branchId, me.id, fromDate, toDate);
  };

  const applyLeave = async (userId: string, input: LeaveApplication, context: AuditContext) => {
    const me = await requireEmployee(userId);
    return leave.createRequest(userId, me.branchId, { ...input, employeeId: me.id }, context, true);
  };

  // Only one's own pending application; an approved leave is cancelled by the
  // office with the approve permission.
  const withdrawLeave = async (userId: string, requestId: string, context: AuditContext) => {
    const me = await requireEmployee(userId);
    const request = (await leave.listRequests(me.branchId, { employeeId: me.id })).find(
      (entry) => entry.id === requestId,
    );
    if (!request) {
      throw new AppError(404, "The leave application was not found", {
        code: "ME_LEAVE_NOT_FOUND",
      });
    }
    if (request.status !== "PENDING") {
      throw new AppError(409, "Only a pending application can be withdrawn. Ask the office.", {
        code: "ME_LEAVE_NOT_PENDING",
      });
    }
    return leave.cancelRequest(userId, me.branchId, requestId, null, context, true);
  };

  // The weekly routine of the current academic year, and substitute classes
  // in the seven days from today.
  const routine = async (userId: string): Promise<MyRoutine> => {
    const me = await requireEmployee(userId);
    const from = today();
    const to = isoDate(new Date(utcDate(from).getTime() + 6 * DAY_MS));
    const year = await repository.currentYear(me.branchId);
    const [entries, substitutes] = await Promise.all([
      year ? repository.findRoutine(me.branchId, year.id, me.id) : Promise.resolve([]),
      repository.findSubstitutes(me.branchId, me.id, utcDate(from), utcDate(to)),
    ]);
    return { academicYear: year, entries, from, to, substitutes };
  };

  return { applyLeave, employee, leaveOverview, previewLeave, routine, withdrawLeave };
};

const meService = createMeService();

export type { LeaveDependency, MeServiceOptions };
export { createMeService, meService, prismaMeRepository };

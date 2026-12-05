import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { toDateText } from "../../utility/fieldSchemas";
import {
  assertPayrollMonthsOpen,
  type LockedPayrollMonths,
  noPayrollLocks,
  prismaLockedPayrollMonths,
} from "../../utility/payrollLock";
import { type Audience, type HolidayRule, holidayReasons } from "../holidays/holiday.calendar";
import { prismaHolidayRepository } from "../holidays/holiday.service";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  AuditContext,
  EmployeeType,
  LeaveEmployee,
  LeaveRepository,
  LeaveRequestRecord,
  LeaveStatus,
  LeaveTypeChanges,
  LeaveTypeFields,
  LeaveTypeRecord,
  RequestFilters,
} from "./leave.interface";
import type { SmsHooks } from "../sms/sms.interface";
import { noSmsHooks, smsHooks } from "../sms/sms.notify";

// Staff leave: organization-wide leave types, branch-scoped requests with a
// single approval step. Days are working days (Fridays and holidays for the
// employee's group are not counted). See docs/LEAVE_MANAGEMENT.md.

const typeSelect = {
  id: true,
  name: true,
  code: true,
  isPaid: true,
  annualQuota: true,
  status: true,
} as const;

const employeeSelect = {
  id: true,
  branchId: true,
  employeeNo: true,
  fullName: true,
  employeeType: true,
  status: true,
  joiningDate: true,
  leavingDate: true,
  userId: true,
} as const;

const requestSelect = {
  id: true,
  branchId: true,
  fromDate: true,
  toDate: true,
  days: true,
  reason: true,
  status: true,
  reviewedAt: true,
  reviewRemarks: true,
  createdAt: true,
  employee: {
    select: { id: true, employeeNo: true, fullName: true, employeeType: true, userId: true },
  },
  leaveType: { select: { id: true, name: true, code: true, isPaid: true } },
  createdBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
} as const;

type RequestRow = Readonly<{
  id: string;
  branchId: string;
  fromDate: Date;
  toDate: Date;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  reviewedAt: Date | null;
  reviewRemarks: string | null;
  createdAt: Date;
  employee: LeaveRequestRecord["employee"];
  leaveType: LeaveRequestRecord["leaveType"];
  createdBy: { name: string } | null;
  reviewedBy: { name: string } | null;
}>;

const toRequest = ({ createdBy, reviewedBy, ...row }: RequestRow): LeaveRequestRecord => ({
  ...row,
  createdByName: createdBy?.name ?? null,
  reviewedByName: reviewedBy?.name ?? null,
});

const yearRange = (year: number) => ({
  gte: new Date(Date.UTC(year, 0, 1)),
  lte: new Date(Date.UTC(year, 11, 31)),
});

// Leave types are organization-wide (branchId NULL).
const globalType = { branchId: null } as const;

const prismaLeaveRepository: LeaveRepository = {
  listTypes: () =>
    prisma.leaveType.findMany({
      where: globalType,
      orderBy: [{ status: "asc" }, { name: "asc" }],
      select: typeSelect,
    }),
  findType: (id) =>
    prisma.leaveType.findFirst({ where: { id, ...globalType }, select: typeSelect }),
  findTypeByCode: (code) =>
    prisma.leaveType.findFirst({ where: { code, ...globalType }, select: typeSelect }),
  createType: (fields) =>
    prisma.leaveType.create({ data: { ...fields, ...globalType }, select: typeSelect }),
  updateType: (id, fields) =>
    prisma.leaveType.update({
      where: { id },
      // Drop keys that were not sent.
      data: Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)),
      select: typeSelect,
    }),
  findEmployee: (id) => prisma.employee.findUnique({ where: { id }, select: employeeSelect }),
  listEmployees: (branchId) =>
    prisma.employee.findMany({
      where: { branchId, status: "ACTIVE" },
      orderBy: { fullName: "asc" },
      select: employeeSelect,
    }),
  async listRequests(branchId, filters) {
    const rows = await prisma.leaveRequest.findMany({
      where: {
        branchId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
        ...(filters.year ? { fromDate: yearRange(filters.year) } : {}),
      },
      orderBy: [{ fromDate: "desc" }, { createdAt: "desc" }],
      take: 500,
      select: requestSelect,
    });
    return rows.map(toRequest);
  },
  async findRequest(id) {
    const row = await prisma.leaveRequest.findUnique({ where: { id }, select: requestSelect });
    return row ? toRequest(row) : null;
  },
  countOverlapping: (employeeId, from, to) =>
    prisma.leaveRequest.count({
      where: {
        employeeId,
        status: { in: ["PENDING", "APPROVED"] },
        fromDate: { lte: to },
        toDate: { gte: from },
      },
    }),
  async sumDays(employeeId, leaveTypeId, year, status) {
    const result = await prisma.leaveRequest.aggregate({
      where: { employeeId, leaveTypeId, status, fromDate: yearRange(year) },
      _sum: { days: true },
    });
    return result._sum.days ?? 0;
  },
  async sumDaysForBranch(branchId, year) {
    const groups = await prisma.leaveRequest.groupBy({
      by: ["employeeId", "leaveTypeId", "status"],
      where: { branchId, status: { in: ["PENDING", "APPROVED"] }, fromDate: yearRange(year) },
      _sum: { days: true },
    });
    return groups.map((group) => ({
      employeeId: group.employeeId,
      leaveTypeId: group.leaveTypeId,
      status: group.status,
      days: group._sum.days ?? 0,
    }));
  },
  async createRequest(data) {
    return toRequest(
      await prisma.leaveRequest.create({
        data: { ...data, status: "PENDING" },
        select: requestSelect,
      }),
    );
  },
  async review(id, review) {
    return toRequest(
      await prisma.leaveRequest.update({
        where: { id },
        data: { ...review, reviewedAt: new Date() },
        select: requestSelect,
      }),
    );
  },
};

const error = (status: number, code: string, message: string, details?: object) =>
  new AppError(status, message, { code, ...(details ? { details } : {}) });

const typeNotFound = () =>
  error(404, "LEAVE_TYPE_NOT_FOUND", "The requested leave type was not found");
const requestNotFound = () =>
  error(404, "LEAVE_REQUEST_NOT_FOUND", "The requested leave application was not found");
const employeeNotFound = () =>
  error(404, "LEAVE_EMPLOYEE_NOT_FOUND", "The employee was not found in this branch");

const DAY_MS = 24 * 60 * 60 * 1000;

const audienceOf = (type: EmployeeType): Exclude<Audience, "students"> =>
  type === "TEACHER" ? "teachers" : "staff";

// Working days in [from, to] for the audience: dates that are not a weekly or
// calendar holiday.
const workingDates = (
  from: Date,
  to: Date,
  rules: readonly HolidayRule[],
  audience: Audience,
): Date[] => {
  const dates: Date[] = [];
  for (let time = from.getTime(); time <= to.getTime(); time += DAY_MS) {
    const date = new Date(time);
    if (holidayReasons(date, rules, audience).length === 0) dates.push(date);
  }
  return dates;
};

type LeaveServiceOptions = Readonly<{
  repository?: LeaveRepository;
  sms?: SmsHooks;
  access?: AccessScope;
  holidayRules?: (from: Date, to: Date) => Promise<readonly HolidayRule[]>;
  audit?: AuditServiceOptions;
  // Months whose payroll is submitted or approved (payroll step 5).
  payrollLocks?: LockedPayrollMonths;
}>;

const presentRequest = (request: LeaveRequestRecord) => ({
  id: request.id,
  employee: {
    id: request.employee.id,
    employeeNo: request.employee.employeeNo,
    fullName: request.employee.fullName,
    employeeType: request.employee.employeeType,
  },
  leaveType: request.leaveType,
  fromDate: toDateText(request.fromDate),
  toDate: toDateText(request.toDate),
  days: request.days,
  reason: request.reason,
  status: request.status,
  createdByName: request.createdByName,
  reviewedByName: request.reviewedByName,
  reviewedAt: request.reviewedAt,
  reviewRemarks: request.reviewRemarks,
  createdAt: request.createdAt,
});

const createLeaveService = (options: LeaveServiceOptions = {}) => {
  const repository = options.repository ?? prismaLeaveRepository;
  // Automatic SMS (docs/SMS.md); none when a test repository is injected.
  const sms = options.sms ?? (options.repository ? noSmsHooks : smsHooks);
  const payrollLocks =
    options.payrollLocks ?? (options.repository ? noPayrollLocks : prismaLockedPayrollMonths);
  const access = options.access ?? prismaAccessScope;
  const holidayRules =
    options.holidayRules ??
    ((from: Date, to: Date) => prismaHolidayRepository.findActiveCandidates(from, to));

  const audit = (
    action: string,
    branchId: string | null,
    entityType: string,
    entityId: string,
    context: AuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "leave",
        branchId,
        entityType,
        entityId,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const hasBranchScope = async (
    actorId: string,
    permission: "leave.approve" | "leave.update",
    branchId: string | null,
  ) => {
    const scope = await access.scopeFor(actorId, permission);
    return scope.kind === "all" || (branchId !== null && scope.branchIds.includes(branchId));
  };

  // ---------------------------------------------------------------- types

  const assertOrganizationScope = async (actorId: string) => {
    if (!(await hasBranchScope(actorId, "leave.update", null))) {
      throw error(
        403,
        "LEAVE_TYPES_REQUIRE_ORGANIZATION_SCOPE",
        "Leave types are organization-wide; only an organization-wide administrator can change them",
      );
    }
  };

  const listTypes = () => repository.listTypes();

  const createType = async (actorId: string, fields: LeaveTypeFields, context: AuditContext) => {
    await assertOrganizationScope(actorId);
    if (await repository.findTypeByCode(fields.code)) {
      throw error(409, "LEAVE_TYPE_CODE_TAKEN", "Another leave type already uses this code");
    }
    const created = await repository.createType(fields);
    await audit("LEAVE_TYPE_CREATED", null, "LeaveType", created.id, context, {
      afterData: created,
    });
    return created;
  };

  const updateType = async (
    actorId: string,
    id: string,
    fields: LeaveTypeChanges,
    context: AuditContext,
  ) => {
    await assertOrganizationScope(actorId);
    const before = await repository.findType(id);
    if (!before) throw typeNotFound();
    if (fields.code && fields.code !== before.code) {
      const other = await repository.findTypeByCode(fields.code);
      if (other && other.id !== id) {
        throw error(409, "LEAVE_TYPE_CODE_TAKEN", "Another leave type already uses this code");
      }
    }
    const updated = await repository.updateType(id, fields);
    await audit("LEAVE_TYPE_UPDATED", null, "LeaveType", id, context, {
      beforeData: before,
      afterData: updated,
    });
    return updated;
  };

  // ------------------------------------------------------------- requests

  const loadEmployee = async (branchId: string, employeeId: string) => {
    const employee = await repository.findEmployee(employeeId);
    if (!employee || employee.branchId !== branchId) throw employeeNotFound();
    return employee;
  };

  const loadRequest = async (branchId: string, requestId: string) => {
    const request = await repository.findRequest(requestId);
    if (!request || request.branchId !== branchId) throw requestNotFound();
    return request;
  };

  // Validates the range for the employee and returns the working dates.
  const countDays = async (employee: LeaveEmployee, from: Date, to: Date) => {
    if (to < from) {
      throw error(
        400,
        "LEAVE_DATE_RANGE_INVALID",
        "The end date must be on or after the start date",
      );
    }
    if (from.getUTCFullYear() !== to.getUTCFullYear()) {
      throw error(
        422,
        "LEAVE_CROSSES_YEAR",
        "A leave application cannot cross the new year; split it into two",
      );
    }
    if (
      (employee.joiningDate && from < employee.joiningDate) ||
      (employee.leavingDate && to > employee.leavingDate)
    ) {
      throw error(
        422,
        "LEAVE_OUTSIDE_EMPLOYMENT",
        "The leave dates fall outside the employee's employment period",
      );
    }
    const rules = await holidayRules(from, to);
    return workingDates(from, to, rules, audienceOf(employee.employeeType));
  };

  const balanceFor = async (employeeId: string, type: LeaveTypeRecord, year: number) => {
    const [approved, pending] = await Promise.all([
      repository.sumDays(employeeId, type.id, year, "APPROVED"),
      repository.sumDays(employeeId, type.id, year, "PENDING"),
    ]);
    return {
      quota: type.annualQuota,
      approved,
      pending,
      remaining: type.annualQuota === null ? null : type.annualQuota - approved,
    };
  };

  const previewDays = async (branchId: string, employeeId: string, from: Date, to: Date) => {
    const employee = await loadEmployee(branchId, employeeId);
    const dates = await countDays(employee, from, to);
    return {
      days: dates.length,
      calendarDays: Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1,
      workingDates: dates.map((date) => toDateText(date)),
    };
  };

  const listRequests = async (branchId: string, filters: RequestFilters) =>
    (await repository.listRequests(branchId, filters)).map(presentRequest);

  const createRequest = async (
    actorId: string,
    branchId: string,
    input: Readonly<{
      employeeId: string;
      leaveTypeId: string;
      fromDate: Date;
      toDate: Date;
      reason: string | null;
    }>,
    context: AuditContext,
    // True when employees apply for themselves on "My leave".
    selfService = false,
  ) => {
    const employee = await loadEmployee(branchId, input.employeeId);
    if (employee.status !== "ACTIVE") {
      throw error(
        422,
        "LEAVE_EMPLOYEE_INACTIVE",
        "Leave can only be requested for an active employee",
      );
    }
    const type = await repository.findType(input.leaveTypeId);
    if (!type) throw typeNotFound();
    if (type.status !== "ACTIVE") {
      throw error(422, "LEAVE_TYPE_INACTIVE", "This leave type is no longer in use");
    }
    const dates = await countDays(employee, input.fromDate, input.toDate);
    if (dates.length === 0) {
      throw error(
        422,
        "LEAVE_NO_WORKING_DAYS",
        "The selected dates are all holidays; there is nothing to take leave from",
      );
    }
    if ((await repository.countOverlapping(employee.id, input.fromDate, input.toDate)) > 0) {
      throw error(
        409,
        "LEAVE_OVERLAP",
        "The employee already has a pending or approved leave on some of these dates",
      );
    }
    const balance = await balanceFor(employee.id, type, input.fromDate.getUTCFullYear());
    if (
      balance.quota !== null &&
      balance.approved + balance.pending + dates.length > balance.quota
    ) {
      throw error(
        422,
        "LEAVE_QUOTA_EXCEEDED",
        `Only ${Math.max(0, balance.quota - balance.approved - balance.pending)} day(s) of ${type.name} are left this year`,
        { ...balance, requested: dates.length },
      );
    }
    const created = await repository.createRequest({
      branchId,
      employeeId: employee.id,
      leaveTypeId: type.id,
      fromDate: input.fromDate,
      toDate: input.toDate,
      days: dates.length,
      reason: input.reason,
      createdById: actorId,
    });
    await audit("LEAVE_REQUESTED", branchId, "LeaveRequest", created.id, context, {
      afterData: {
        employeeNo: employee.employeeNo,
        leaveType: type.code,
        fromDate: toDateText(input.fromDate),
        toDate: toDateText(input.toDate),
        days: dates.length,
        ...(selfService ? { selfService: true } : {}),
      },
    });
    return presentRequest(created);
  };

  const reviewRequest = async (
    actorId: string,
    branchId: string,
    requestId: string,
    decision: "APPROVED" | "REJECTED",
    remarks: string | null,
    context: AuditContext,
  ) => {
    const request = await loadRequest(branchId, requestId);
    if (request.status !== "PENDING") {
      throw error(
        409,
        "LEAVE_NOT_PENDING",
        "Only a pending application can be approved or rejected",
      );
    }
    if (request.employee.userId !== null && request.employee.userId === actorId) {
      throw error(403, "LEAVE_SELF_REVIEW", "You cannot approve or reject your own leave");
    }
    if (decision === "REJECTED" && !remarks) {
      throw error(422, "LEAVE_REMARKS_REQUIRED", "Give a reason for rejecting the application");
    }
    if (decision === "APPROVED") {
      // Approved unpaid leave changes the payroll of its months.
      await assertPayrollMonthsOpen(
        payrollLocks,
        branchId,
        request.fromDate,
        request.toDate,
        "approved leave",
      );
      const type = await repository.findType(request.leaveType.id);
      if (type?.annualQuota !== null && type?.annualQuota !== undefined) {
        const approved = await repository.sumDays(
          request.employee.id,
          type.id,
          request.fromDate.getUTCFullYear(),
          "APPROVED",
        );
        if (approved + request.days > type.annualQuota) {
          throw error(
            422,
            "LEAVE_QUOTA_EXCEEDED",
            `Approving would exceed the ${type.name} quota of ${type.annualQuota} day(s)`,
            { quota: type.annualQuota, approved, requested: request.days },
          );
        }
      }
    }
    const updated = await repository.review(requestId, {
      status: decision,
      reviewedById: actorId,
      reviewRemarks: remarks,
    });
    await audit(
      decision === "APPROVED" ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
      branchId,
      "LeaveRequest",
      requestId,
      context,
      { beforeData: { status: request.status }, afterData: { status: decision, remarks } },
    );
    sms.leaveDecision(requestId, actorId);
    return presentRequest(updated);
  };

  const cancelRequest = async (
    actorId: string,
    branchId: string,
    requestId: string,
    remarks: string | null,
    context: AuditContext,
    // True when employees withdraw their own pending application on "My leave".
    selfService = false,
  ) => {
    const request = await loadRequest(branchId, requestId);
    if (request.status !== "PENDING" && request.status !== "APPROVED") {
      throw error(
        409,
        "LEAVE_NOT_CANCELLABLE",
        "Only a pending or approved application can be cancelled",
      );
    }
    // Withdrawing an approved leave undoes a decision, so it needs approval rights.
    if (request.status === "APPROVED") {
      if (!(await hasBranchScope(actorId, "leave.approve", branchId))) {
        throw error(
          403,
          "LEAVE_CANCEL_FORBIDDEN",
          "Cancelling an approved leave needs the leave approve permission",
        );
      }
      if (!remarks) {
        throw error(
          422,
          "LEAVE_REMARKS_REQUIRED",
          "Give a reason for cancelling an approved leave",
        );
      }
      await assertPayrollMonthsOpen(
        payrollLocks,
        branchId,
        request.fromDate,
        request.toDate,
        "approved leave",
      );
    }
    const updated = await repository.review(requestId, {
      status: "CANCELLED",
      reviewedById: actorId,
      reviewRemarks: remarks,
    });
    await audit("LEAVE_CANCELLED", branchId, "LeaveRequest", requestId, context, {
      beforeData: { status: request.status },
      afterData: { status: "CANCELLED", remarks, ...(selfService ? { selfService: true } : {}) },
    });
    return presentRequest(updated);
  };

  // Per employee and leave type for the year.
  const getBalances = async (branchId: string, year: number) => {
    const [employees, types, totals] = await Promise.all([
      repository.listEmployees(branchId),
      repository.listTypes(),
      repository.sumDaysForBranch(branchId, year),
    ]);
    const activeTypes = types.filter((type) => type.status === "ACTIVE");
    const total = (employeeId: string, leaveTypeId: string, status: LeaveStatus) =>
      totals.find(
        (row) =>
          row.employeeId === employeeId && row.leaveTypeId === leaveTypeId && row.status === status,
      )?.days ?? 0;
    const rows = employees.map((employee) => ({
      employeeId: employee.id,
      employeeNo: employee.employeeNo,
      fullName: employee.fullName,
      employeeType: employee.employeeType,
      balances: activeTypes.map((type) => {
        const approved = total(employee.id, type.id, "APPROVED");
        return {
          leaveTypeId: type.id,
          quota: type.annualQuota,
          approved,
          pending: total(employee.id, type.id, "PENDING"),
          remaining: type.annualQuota === null ? null : type.annualQuota - approved,
        };
      }),
    }));
    return {
      year,
      leaveTypes: activeTypes.map(({ id, name, code, isPaid, annualQuota }) => ({
        id,
        name,
        code,
        isPaid,
        annualQuota,
      })),
      employees: rows,
    };
  };

  return {
    cancelRequest,
    createRequest,
    createType,
    getBalances,
    listRequests,
    listTypes,
    previewDays,
    reviewRequest,
    updateType,
  };
};

const leaveService = createLeaveService();

export type { LeaveServiceOptions };
export { createLeaveService, leaveService, prismaLeaveRepository, workingDates };

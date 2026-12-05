import { prisma } from "../../lib/prisma";
import { yearRosterStatus, yearRosterStudentStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { toDateText } from "../../utility/fieldSchemas";
import type { HolidayRule } from "../holidays/holiday.calendar";
import { prismaHolidayRepository } from "../holidays/holiday.service";
import { workingDates } from "../leave/leave.service";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import type {
  AuditContext,
  LeaveStudent,
  RequestFilters,
  StudentLeaveRecord,
  StudentLeaveRepository,
} from "./student-leave.interface";

// Student leave: entered by the office (usually on a guardian's request),
// approved in one step. No quota. Days are school days (Fridays and student
// holidays are not counted). See docs/STUDENT_LEAVE.md.

// Numeric roll order (2 before 10); students without a roll go last by name.
const byRoll = (left: LeaveStudent, right: LeaveStudent): number => {
  const a = left.rollNumber === null ? Number.POSITIVE_INFINITY : Number(left.rollNumber);
  const b = right.rollNumber === null ? Number.POSITIVE_INFINITY : Number(right.rollNumber);
  if (a !== b && !Number.isNaN(a) && !Number.isNaN(b)) return a - b;
  return (
    (left.rollNumber ?? "~").localeCompare(right.rollNumber ?? "~") ||
    left.fullName.localeCompare(right.fullName)
  );
};

const studentSelect = {
  id: true,
  branchId: true,
  studentNumber: true,
  fullName: true,
  status: true,
  enrollments: {
    where: { status: "ACTIVE" as const },
    orderBy: { startDate: "desc" as const },
    take: 1,
    select: {
      rollNumber: true,
      class: { select: { name: true } },
      section: { select: { name: true } },
    },
  },
} as const;

type StudentRow = Readonly<{
  id: string;
  branchId: string;
  studentNumber: string;
  fullName: string;
  status: string;
  enrollments: readonly Readonly<{
    rollNumber: string | null;
    class: { name: string };
    section: { name: string } | null;
  }>[];
}>;

const toStudent = ({ enrollments, ...row }: StudentRow): LeaveStudent => ({
  ...row,
  className: enrollments[0]?.class.name ?? null,
  sectionName: enrollments[0]?.section?.name ?? null,
  rollNumber: enrollments[0]?.rollNumber ?? null,
});

const requestSelect = {
  id: true,
  branchId: true,
  studentId: true,
  fromDate: true,
  toDate: true,
  days: true,
  reason: true,
  requestedBy: true,
  status: true,
  reviewedAt: true,
  reviewRemarks: true,
  createdAt: true,
  createdBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
} as const;

type RequestRow = Omit<StudentLeaveRecord, "createdByName" | "reviewedByName"> & {
  createdBy: { name: string } | null;
  reviewedBy: { name: string } | null;
};

const toRequest = ({ createdBy, reviewedBy, ...row }: RequestRow): StudentLeaveRecord => ({
  ...row,
  createdByName: createdBy?.name ?? null,
  reviewedByName: reviewedBy?.name ?? null,
});

const prismaStudentLeaveRepository: StudentLeaveRepository = {
  async findStudent(id) {
    const row = await prisma.student.findUnique({ where: { id }, select: studentSelect });
    return row ? toStudent(row) : null;
  },
  async findStudents(ids) {
    const rows = await prisma.student.findMany({
      where: { id: { in: [...ids] } },
      select: studentSelect,
    });
    return rows.map(toStudent);
  },
  async listSections(branchId) {
    const rows = await prisma.section.findMany({
      where: {
        branchId,
        status: "ACTIVE",
        class: { status: "ACTIVE" },
        academicYear: { status: "ACTIVE" },
      },
      select: {
        id: true,
        name: true,
        class: { select: { id: true, name: true, displayOrder: true } },
        academicYear: { select: { id: true, name: true, isCurrent: true } },
      },
    });
    return rows
      .map((row) => ({
        id: row.id,
        name: row.name,
        classId: row.class.id,
        className: row.class.name,
        classOrder: row.class.displayOrder,
        academicYearId: row.academicYear.id,
        academicYearName: row.academicYear.name,
        isCurrentYear: row.academicYear.isCurrent,
      }))
      .sort(
        (left, right) =>
          left.classOrder - right.classOrder ||
          left.className.localeCompare(right.className) ||
          left.name.localeCompare(right.name),
      );
  },
  async listSectionStudents(sectionId) {
    const enrollments = await prisma.enrollment.findMany({
      where: { sectionId, status: yearRosterStatus, student: { status: yearRosterStudentStatus } },
      select: {
        rollNumber: true,
        class: { select: { name: true } },
        section: { select: { name: true } },
        student: {
          select: { id: true, branchId: true, studentNumber: true, fullName: true, status: true },
        },
      },
    });
    return enrollments
      .map((enrollment) => ({
        ...enrollment.student,
        className: enrollment.class.name,
        sectionName: enrollment.section?.name ?? null,
        rollNumber: enrollment.rollNumber,
      }))
      .sort(byRoll);
  },
  async findSectionBranch(sectionId) {
    return (
      (await prisma.section.findUnique({ where: { id: sectionId }, select: { branchId: true } }))
        ?.branchId ?? null
    );
  },
  async searchStudents(branchId, search) {
    const rows = await prisma.student.findMany({
      where: {
        branchId,
        status: "ACTIVE",
        OR: [
          { fullName: { contains: search, mode: "insensitive" } },
          { studentNumber: { contains: search, mode: "insensitive" } },
        ],
      },
      orderBy: { fullName: "asc" },
      take: 20,
      select: studentSelect,
    });
    return rows.map(toStudent);
  },
  async listRequests(branchId, filters) {
    const rows = await prisma.studentLeave.findMany({
      where: {
        branchId,
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.studentId ? { studentId: filters.studentId } : {}),
        ...(filters.year
          ? {
              fromDate: {
                gte: new Date(Date.UTC(filters.year, 0, 1)),
                lte: new Date(Date.UTC(filters.year, 11, 31)),
              },
            }
          : {}),
      },
      orderBy: [{ fromDate: "desc" }, { createdAt: "desc" }],
      take: 500,
      select: requestSelect,
    });
    return rows.map(toRequest);
  },
  async findRequest(id) {
    const row = await prisma.studentLeave.findUnique({ where: { id }, select: requestSelect });
    return row ? toRequest(row) : null;
  },
  countOverlapping: (studentId, from, to) =>
    prisma.studentLeave.count({
      where: {
        studentId,
        status: { in: ["PENDING", "APPROVED"] },
        fromDate: { lte: to },
        toDate: { gte: from },
      },
    }),
  async createRequest(data) {
    return toRequest(
      await prisma.studentLeave.create({
        data: { ...data, status: "PENDING" },
        select: requestSelect,
      }),
    );
  },
  async review(id, review) {
    return toRequest(
      await prisma.studentLeave.update({
        where: { id },
        data: { ...review, reviewedAt: new Date() },
        select: requestSelect,
      }),
    );
  },
};

const error = (status: number, code: string, message: string) =>
  new AppError(status, message, { code });

const studentNotFound = () =>
  error(404, "STUDENT_LEAVE_STUDENT_NOT_FOUND", "The student was not found in this branch");
const requestNotFound = () =>
  error(404, "LEAVE_REQUEST_NOT_FOUND", "The requested leave application was not found");

const DAY_MS = 24 * 60 * 60 * 1000;

type StudentLeaveServiceOptions = Readonly<{
  repository?: StudentLeaveRepository;
  access?: AccessScope;
  holidayRules?: (from: Date, to: Date) => Promise<readonly HolidayRule[]>;
  audit?: AuditServiceOptions;
}>;

const presentStudent = (student: LeaveStudent) => ({
  id: student.id,
  studentNumber: student.studentNumber,
  fullName: student.fullName,
  className: student.className,
  sectionName: student.sectionName,
  rollNumber: student.rollNumber,
});

const createStudentLeaveService = (options: StudentLeaveServiceOptions = {}) => {
  const repository = options.repository ?? prismaStudentLeaveRepository;
  const access = options.access ?? prismaAccessScope;
  const holidayRules =
    options.holidayRules ??
    ((from: Date, to: Date) => prismaHolidayRepository.findActiveCandidates(from, to));

  const audit = (
    action: string,
    branchId: string,
    entityId: string,
    context: AuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "student-leave",
        branchId,
        entityType: "StudentLeave",
        entityId,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const loadStudent = async (branchId: string, studentId: string) => {
    const student = await repository.findStudent(studentId);
    if (!student || student.branchId !== branchId) throw studentNotFound();
    return student;
  };

  const loadRequest = async (branchId: string, requestId: string) => {
    const request = await repository.findRequest(requestId);
    if (!request || request.branchId !== branchId) throw requestNotFound();
    return request;
  };

  const countDays = async (from: Date, to: Date) => {
    if (to < from) {
      throw error(
        400,
        "LEAVE_DATE_RANGE_INVALID",
        "The end date must be on or after the start date",
      );
    }
    return workingDates(from, to, await holidayRules(from, to), "students");
  };

  const withStudents = async (requests: readonly StudentLeaveRecord[]) => {
    const students = new Map(
      (
        await repository.findStudents([...new Set(requests.map((request) => request.studentId))])
      ).map((student) => [student.id, student]),
    );
    return requests.map((request) => present(request, students.get(request.studentId) ?? null));
  };

  const present = (request: StudentLeaveRecord, student: LeaveStudent | null) => ({
    id: request.id,
    student: student ? presentStudent(student) : null,
    fromDate: toDateText(request.fromDate),
    toDate: toDateText(request.toDate),
    days: request.days,
    reason: request.reason,
    requestedBy: request.requestedBy,
    status: request.status,
    createdByName: request.createdByName,
    reviewedByName: request.reviewedByName,
    reviewedAt: request.reviewedAt,
    reviewRemarks: request.reviewRemarks,
    createdAt: request.createdAt,
  });

  const presentOne = async (request: StudentLeaveRecord) =>
    present(request, await repository.findStudent(request.studentId));

  const searchStudents = async (branchId: string, search: string) =>
    (await repository.searchStudents(branchId, search)).map(presentStudent);

  const listSections = async (branchId: string) =>
    (await repository.listSections(branchId)).map(({ classOrder: _order, ...section }) => section);

  const listSectionStudents = async (branchId: string, sectionId: string) => {
    if ((await repository.findSectionBranch(sectionId)) !== branchId) {
      throw error(404, "SECTION_NOT_FOUND", "The requested section was not found");
    }
    return (await repository.listSectionStudents(sectionId)).map(presentStudent);
  };

  const listRequests = async (branchId: string, filters: RequestFilters) =>
    withStudents(await repository.listRequests(branchId, filters));

  const previewDays = async (branchId: string, studentId: string, from: Date, to: Date) => {
    await loadStudent(branchId, studentId);
    const dates = await countDays(from, to);
    return {
      days: dates.length,
      calendarDays: Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1,
      workingDates: dates.map((date) => toDateText(date)),
    };
  };

  const createRequest = async (
    actorId: string,
    branchId: string,
    input: Readonly<{
      studentId: string;
      fromDate: Date;
      toDate: Date;
      reason: string;
      requestedBy: string | null;
    }>,
    context: AuditContext,
  ) => {
    const student = await loadStudent(branchId, input.studentId);
    if (student.status !== "ACTIVE" || student.className === null) {
      throw error(
        422,
        "STUDENT_LEAVE_STUDENT_INACTIVE",
        "Leave can only be recorded for an active, enrolled student",
      );
    }
    const dates = await countDays(input.fromDate, input.toDate);
    if (dates.length === 0) {
      throw error(
        422,
        "LEAVE_NO_WORKING_DAYS",
        "The selected dates are all holidays; there is nothing to take leave from",
      );
    }
    if ((await repository.countOverlapping(student.id, input.fromDate, input.toDate)) > 0) {
      throw error(
        409,
        "LEAVE_OVERLAP",
        "The student already has a pending or approved leave on some of these dates",
      );
    }
    const created = await repository.createRequest({
      branchId,
      studentId: student.id,
      fromDate: input.fromDate,
      toDate: input.toDate,
      days: dates.length,
      reason: input.reason,
      requestedBy: input.requestedBy,
      createdById: actorId,
    });
    await audit("STUDENT_LEAVE_REQUESTED", branchId, created.id, context, {
      afterData: {
        studentNumber: student.studentNumber,
        fromDate: toDateText(input.fromDate),
        toDate: toDateText(input.toDate),
        days: dates.length,
      },
    });
    return present(created, student);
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
    if (decision === "REJECTED" && !remarks) {
      throw error(422, "LEAVE_REMARKS_REQUIRED", "Give a reason for rejecting the application");
    }
    const updated = await repository.review(requestId, {
      status: decision,
      reviewedById: actorId,
      reviewRemarks: remarks,
    });
    await audit(
      decision === "APPROVED" ? "STUDENT_LEAVE_APPROVED" : "STUDENT_LEAVE_REJECTED",
      branchId,
      requestId,
      context,
      { beforeData: { status: request.status }, afterData: { status: decision, remarks } },
    );
    return presentOne(updated);
  };

  const cancelRequest = async (
    actorId: string,
    branchId: string,
    requestId: string,
    remarks: string | null,
    context: AuditContext,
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
      const scope = await access.scopeFor(actorId, "student-leave.approve");
      if (scope.kind !== "all" && !scope.branchIds.includes(branchId)) {
        throw error(
          403,
          "LEAVE_CANCEL_FORBIDDEN",
          "Cancelling an approved leave needs the student leave approve permission",
        );
      }
      if (!remarks) {
        throw error(
          422,
          "LEAVE_REMARKS_REQUIRED",
          "Give a reason for cancelling an approved leave",
        );
      }
    }
    const updated = await repository.review(requestId, {
      status: "CANCELLED",
      reviewedById: actorId,
      reviewRemarks: remarks,
    });
    await audit("STUDENT_LEAVE_CANCELLED", branchId, requestId, context, {
      beforeData: { status: request.status },
      afterData: { status: "CANCELLED", remarks },
    });
    return presentOne(updated);
  };

  return {
    cancelRequest,
    createRequest,
    listRequests,
    previewDays,
    reviewRequest,
    listSectionStudents,
    listSections,
    searchStudents,
  };
};

const studentLeaveService = createStudentLeaveService();

export type { StudentLeaveServiceOptions };
export { createStudentLeaveService, prismaStudentLeaveRepository, studentLeaveService };

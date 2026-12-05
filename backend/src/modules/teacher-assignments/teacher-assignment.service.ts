import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import type {
  CreateTeacherAssignmentInput,
  TeacherAssignmentAuditContext,
  TeacherAssignmentListFilters,
  TeacherAssignmentRecord,
  TeacherAssignmentRepository,
} from "./teacher-assignment.interface";

const select = {
  id: true,
  branchId: true,
  academicYearId: true,
  employeeId: true,
  sectionId: true,
  subjectId: true,
  createdAt: true,
  employee: { select: { id: true, employeeNo: true, fullName: true, status: true } },
  subject: { select: { id: true, name: true, code: true } },
  section: { select: { id: true, name: true, class: { select: { id: true, name: true } } } },
  academicYear: { select: { id: true, name: true } },
} as const;

const prismaTeacherAssignmentRepository: TeacherAssignmentRepository = {
  async findMany(branchId, filters) {
    return prisma.teacherAssignment.findMany({
      where: {
        branchId,
        ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
        ...(filters.employeeId ? { employeeId: filters.employeeId } : {}),
        ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
      },
      select,
      orderBy: [{ subject: { name: "asc" } }, { employee: { fullName: "asc" } }],
    });
  },
  async findById(assignmentId) {
    return prisma.teacherAssignment.findUnique({ where: { id: assignmentId }, select });
  },
  async findSection(sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: sectionId },
      select: {
        branchId: true,
        classId: true,
        academicYearId: true,
        status: true,
        academicYear: { select: { status: true } },
      },
    });
    return section
      ? {
          branchId: section.branchId,
          classId: section.classId,
          academicYearId: section.academicYearId,
          status: section.status,
          academicYearStatus: section.academicYear.status,
        }
      : null;
  },
  async findSubject(subjectId) {
    return prisma.subject.findUnique({
      where: { id: subjectId },
      select: { branchId: true, status: true },
    });
  },
  async isSubjectOfferedInClass(classId, subjectId, academicYearId) {
    const link = await prisma.classSubject.findUnique({
      where: { classId_subjectId_academicYearId: { classId, subjectId, academicYearId } },
      select: { id: true },
    });
    return link !== null;
  },
  async findEmployee(employeeId) {
    return prisma.employee.findUnique({
      where: { id: employeeId },
      select: { branchId: true, status: true, employeeType: true },
    });
  },
  async listTeachers(branchId) {
    return prisma.employee.findMany({
      where: { branchId, employeeType: "TEACHER", status: "ACTIVE" },
      select: { id: true, employeeNo: true, fullName: true },
      orderBy: [{ fullName: "asc" }, { employeeNo: "asc" }],
    });
  },
  async create(data) {
    return prisma.teacherAssignment.create({ data, select });
  },
  async delete(assignmentId) {
    await prisma.teacherAssignment.delete({ where: { id: assignmentId } });
  },
};

type InvalidField = Readonly<{ field: "sectionId" | "subjectId" | "employeeId"; reason: string }>;

const notFound = () =>
  new AppError(404, "The requested teacher assignment was not found", {
    code: "TEACHER_ASSIGNMENT_NOT_FOUND",
  });
const duplicate = () =>
  new AppError(409, "This teacher is already assigned to this subject in this section", {
    code: "TEACHER_ASSIGNMENT_EXISTS",
  });
const invalidContext = (fields: readonly InvalidField[]) =>
  new AppError(422, "The section, subject, or teacher cannot be used for this assignment", {
    code: "TEACHER_ASSIGNMENT_CONTEXT_INVALID",
    details: { fields },
  });

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const snapshot = (item: TeacherAssignmentRecord) => ({
  academicYear: item.academicYear.name,
  class: item.section.class.name,
  section: item.section.name,
  subjectCode: item.subject.code,
  employeeNo: item.employee.employeeNo,
  teacher: item.employee.fullName,
});

type TeacherAssignmentServiceOptions = Readonly<{
  repository?: TeacherAssignmentRepository;
  audit?: AuditServiceOptions;
}>;

const createTeacherAssignmentService = (options: TeacherAssignmentServiceOptions = {}) => {
  const repository = options.repository ?? prismaTeacherAssignmentRepository;

  const getForBranch = async (
    assignmentId: string,
    branchId: string,
  ): Promise<TeacherAssignmentRecord> => {
    const item = await repository.findById(assignmentId);
    if (!item || item.branchId !== branchId) {
      throw notFound();
    }
    return item;
  };

  // Every referenced record must belong to the branch and be usable. A
  // reference from another branch is reported the same as a missing one so
  // that IDs from other branches are not confirmed.
  const resolveAcademicYear = async (input: CreateTeacherAssignmentInput): Promise<string> => {
    const invalid: InvalidField[] = [];
    const [section, subject, employee] = await Promise.all([
      repository.findSection(input.sectionId),
      repository.findSubject(input.subjectId),
      repository.findEmployee(input.employeeId),
    ]);

    if (!section || section.branchId !== input.branchId) {
      invalid.push({ field: "sectionId", reason: "NOT_FOUND" });
    } else if (section.status !== "ACTIVE" || section.academicYearStatus !== "ACTIVE") {
      invalid.push({ field: "sectionId", reason: "INACTIVE" });
    }

    if (!subject || subject.branchId !== input.branchId) {
      invalid.push({ field: "subjectId", reason: "NOT_FOUND" });
    } else if (subject.status !== "ACTIVE") {
      invalid.push({ field: "subjectId", reason: "INACTIVE" });
    } else if (
      section &&
      section.branchId === input.branchId &&
      !(await repository.isSubjectOfferedInClass(
        section.classId,
        input.subjectId,
        section.academicYearId,
      ))
    ) {
      invalid.push({ field: "subjectId", reason: "NOT_ASSIGNED_TO_CLASS" });
    }

    if (!employee || employee.branchId !== input.branchId) {
      invalid.push({ field: "employeeId", reason: "NOT_FOUND" });
    } else if (employee.employeeType !== "TEACHER") {
      invalid.push({ field: "employeeId", reason: "NOT_A_TEACHER" });
    } else if (employee.status !== "ACTIVE") {
      invalid.push({ field: "employeeId", reason: "INACTIVE" });
    }

    if (invalid.length > 0 || !section) {
      throw invalidContext(invalid);
    }
    return section.academicYearId;
  };

  const createAssignment = async (
    input: CreateTeacherAssignmentInput,
    context: TeacherAssignmentAuditContext,
  ): Promise<TeacherAssignmentRecord> => {
    const academicYearId = await resolveAcademicYear(input);

    let item: TeacherAssignmentRecord;
    try {
      item = await repository.create({
        branchId: input.branchId,
        academicYearId,
        sectionId: input.sectionId,
        subjectId: input.subjectId,
        employeeId: input.employeeId,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw duplicate();
      }
      throw error;
    }

    await recordAuditEvent(
      {
        ...context,
        action: "TEACHER_ASSIGNED",
        module: "academic-setup",
        branchId: item.branchId,
        entityType: "TeacherAssignment",
        entityId: item.id,
        afterData: snapshot(item),
      },
      options.audit,
    );
    return item;
  };

  const removeAssignment = async (
    assignmentId: string,
    branchId: string,
    context: TeacherAssignmentAuditContext,
  ): Promise<void> => {
    const before = await getForBranch(assignmentId, branchId);
    await repository.delete(assignmentId);
    await recordAuditEvent(
      {
        ...context,
        action: "TEACHER_ASSIGNMENT_REMOVED",
        module: "academic-setup",
        branchId,
        entityType: "TeacherAssignment",
        entityId: assignmentId,
        beforeData: snapshot(before),
      },
      options.audit,
    );
  };

  return {
    createAssignment,
    getForBranch,
    listAssignments: (branchId: string, filters: TeacherAssignmentListFilters) =>
      repository.findMany(branchId, filters),
    listTeachers: (branchId: string) => repository.listTeachers(branchId),
    removeAssignment,
  };
};

const teacherAssignmentService = createTeacherAssignmentService();

export {
  createTeacherAssignmentService,
  prismaTeacherAssignmentRepository,
  teacherAssignmentService,
};
export type { TeacherAssignmentServiceOptions };

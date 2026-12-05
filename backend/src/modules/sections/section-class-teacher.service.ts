import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { recordAuditEvent, type AuditServiceOptions } from "../../utility/auditLog";
import type {
  SectionAuditContext,
  SectionClassTeacherRepository,
  SectionRecord,
} from "./section.interface";
import { sectionNotFound, sectionSelect, toSectionRecord } from "./section.service";

const prismaSectionClassTeacherRepository: SectionClassTeacherRepository = {
  async findSection(sectionId) {
    const section = await prisma.section.findUnique({
      where: { id: sectionId },
      select: {
        branchId: true,
        status: true,
        classTeacherId: true,
        academicYear: { select: { status: true } },
      },
    });
    return section
      ? {
          branchId: section.branchId,
          status: section.status,
          classTeacherId: section.classTeacherId,
          academicYearStatus: section.academicYear.status,
        }
      : null;
  },
  async findEmployee(employeeId) {
    return prisma.employee.findUnique({
      where: { id: employeeId },
      select: { branchId: true, status: true, employeeType: true },
    });
  },
  async findRecord(sectionId) {
    return toSectionRecord(
      await prisma.section.findUniqueOrThrow({ where: { id: sectionId }, select: sectionSelect }),
    );
  },
  async setClassTeacher(sectionId, employeeId) {
    return toSectionRecord(
      await prisma.section.update({
        where: { id: sectionId },
        data: { classTeacherId: employeeId },
        select: sectionSelect,
      }),
    );
  },
};

type InvalidField = Readonly<{ field: "sectionId" | "employeeId"; reason: string }>;

const invalidClassTeacher = (fields: readonly InvalidField[]) =>
  new AppError(422, "This teacher cannot be set as the class teacher of this section", {
    code: "SECTION_CLASS_TEACHER_INVALID",
    details: { fields },
  });

const teacherSnapshot = (item: SectionRecord) =>
  item.classTeacher
    ? { employeeNo: item.classTeacher.employeeNo, teacher: item.classTeacher.fullName }
    : null;

type SectionClassTeacherServiceOptions = Readonly<{
  repository?: SectionClassTeacherRepository;
  audit?: AuditServiceOptions;
}>;

const createSectionClassTeacherService = (options: SectionClassTeacherServiceOptions = {}) => {
  const repository = options.repository ?? prismaSectionClassTeacherRepository;

  // Sets (employeeId) or clears (null) the single class teacher of a section.
  // Clearing is always allowed so an inactive section or teacher can be tidied up.
  const setClassTeacher = async (
    sectionId: string,
    branchId: string,
    employeeId: string | null,
    context: SectionAuditContext,
  ): Promise<SectionRecord> => {
    const section = await repository.findSection(sectionId);
    if (!section || section.branchId !== branchId) {
      throw sectionNotFound();
    }

    if (section.classTeacherId === employeeId) {
      return repository.findRecord(sectionId);
    }

    if (employeeId !== null) {
      const invalid: InvalidField[] = [];
      if (section.status !== "ACTIVE" || section.academicYearStatus !== "ACTIVE") {
        invalid.push({ field: "sectionId", reason: "INACTIVE" });
      }

      // An employee from another branch is reported as missing so IDs are not confirmed.
      const employee = await repository.findEmployee(employeeId);
      if (!employee || employee.branchId !== branchId) {
        invalid.push({ field: "employeeId", reason: "NOT_FOUND" });
      } else if (employee.employeeType !== "TEACHER") {
        invalid.push({ field: "employeeId", reason: "NOT_A_TEACHER" });
      } else if (employee.status !== "ACTIVE") {
        invalid.push({ field: "employeeId", reason: "INACTIVE" });
      }

      if (invalid.length > 0) {
        throw invalidClassTeacher(invalid);
      }
    }

    const before = section.classTeacherId === null ? null : await repository.findRecord(sectionId);
    const item = await repository.setClassTeacher(sectionId, employeeId);

    await recordAuditEvent(
      {
        ...context,
        action:
          employeeId === null ? "SECTION_CLASS_TEACHER_REMOVED" : "SECTION_CLASS_TEACHER_ASSIGNED",
        module: "academic-setup",
        branchId,
        entityType: "Section",
        entityId: sectionId,
        beforeData: { section: item.name, classTeacher: before ? teacherSnapshot(before) : null },
        afterData: { section: item.name, classTeacher: teacherSnapshot(item) },
      },
      options.audit,
    );

    return item;
  };

  return { setClassTeacher };
};

const sectionClassTeacherService = createSectionClassTeacherService();

export {
  createSectionClassTeacherService,
  prismaSectionClassTeacherRepository,
  sectionClassTeacherService,
};
export type { SectionClassTeacherServiceOptions };

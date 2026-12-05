import { prisma } from "../../lib/prisma";
import { yearRosterStatus } from "../../utility/enrollmentRoster";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import type {
  AuditContext,
  Choice,
  ChoiceChange,
  ChoosableSubject,
  SectionChoices,
  SectionRef,
  SectionStudent,
  StudentChoicesInput,
  StudentSubjectRepository,
} from "./student-subject.interface";

// Student subject choice: which optional and 4th subjects each student of a
// section takes. Compulsory subjects apply to everyone and are not stored.
// Mark sheets (7.4) and results (7.6) use these choices. See
// docs/STUDENT_SUBJECTS.md.

const transactionOptions = { maxWait: 15_000, timeout: 60_000 } as const;

const prismaStudentSubjectRepository: StudentSubjectRepository = {
  async findOptions(branchId) {
    const [years, sections] = await Promise.all([
      prisma.academicYear.findMany({
        where: { branchId, status: "ACTIVE" },
        select: { id: true, name: true, isCurrent: true },
        orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
      }),
      prisma.section.findMany({
        where: { branchId, status: "ACTIVE" },
        select: {
          id: true,
          name: true,
          academicYearId: true,
          class: { select: { id: true, name: true, displayOrder: true } },
        },
        orderBy: [{ class: { displayOrder: "asc" } }, { name: "asc" }],
      }),
    ]);
    return { years, sections };
  },
  async findSection(sectionId) {
    const row = await prisma.section.findUnique({
      where: { id: sectionId },
      select: {
        id: true,
        branchId: true,
        academicYearId: true,
        classId: true,
        name: true,
        class: { select: { name: true } },
      },
    });
    return row ? { ...row, className: row.class.name } : null;
  },
  async findChoosable(section) {
    const rows = await prisma.classSubject.findMany({
      where: {
        academicYearId: section.academicYearId,
        classId: section.classId,
        role: { in: ["OPTIONAL", "FOURTH"] },
      },
      select: {
        id: true,
        subjectId: true,
        role: true,
        subject: { select: { name: true, code: true } },
      },
      orderBy: { subject: { name: "asc" } },
    });
    return rows.map((row) => ({
      classSubjectId: row.id,
      subjectId: row.subjectId,
      name: row.subject.name,
      code: row.subject.code,
      role: row.role === "FOURTH" ? "FOURTH" : "OPTIONAL",
    }));
  },
  async findStudents(section) {
    const rows = await prisma.enrollment.findMany({
      where: {
        sectionId: section.id,
        academicYearId: section.academicYearId,
        status: yearRosterStatus,
      },
      select: {
        id: true,
        studentId: true,
        rollNumber: true,
        student: { select: { fullName: true, studentNumber: true } },
        subjects: { select: { classSubjectId: true, role: true } },
      },
    });
    return rows.map((row) => ({
      enrollmentId: row.id,
      studentId: row.studentId,
      name: row.student.fullName,
      studentNumber: row.student.studentNumber,
      rollNumber: row.rollNumber,
      choices: row.subjects.map((choice) => ({
        classSubjectId: choice.classSubjectId,
        role: choice.role === "FOURTH" ? "FOURTH" : "OPTIONAL",
      })),
    }));
  },
  async findMarked(section, subjects) {
    const bySubject = new Map(
      subjects.map((subject) => [subject.subjectId, subject.classSubjectId]),
    );
    const marks = await prisma.studentMark.findMany({
      where: {
        subjectId: { in: [...bySubject.keys()] },
        exam: { academicYearId: section.academicYearId, classId: section.classId },
      },
      select: { studentId: true, subjectId: true },
      distinct: ["studentId", "subjectId"],
    });
    const result = new Map<string, string[]>();
    for (const mark of marks) {
      const list = result.get(mark.studentId) ?? [];
      list.push(bySubject.get(mark.subjectId) as string);
      result.set(mark.studentId, list);
    }
    return result;
  },
  async apply(changes) {
    await prisma.$transaction(async (tx) => {
      // Removals and role changes first, so a 4th subject can move between
      // subjects in one save without hitting the one-4th-subject index.
      for (const change of changes) {
        if (change.remove.length > 0) {
          await tx.studentSubject.deleteMany({
            where: {
              enrollmentId: change.enrollmentId,
              classSubjectId: { in: [...change.remove] },
            },
          });
        }
        for (const choice of change.update.filter((entry) => entry.role === "OPTIONAL")) {
          await tx.studentSubject.update({
            where: {
              enrollmentId_classSubjectId: {
                enrollmentId: change.enrollmentId,
                classSubjectId: choice.classSubjectId,
              },
            },
            data: { role: choice.role },
          });
        }
      }
      for (const change of changes) {
        for (const choice of change.update.filter((entry) => entry.role === "FOURTH")) {
          await tx.studentSubject.update({
            where: {
              enrollmentId_classSubjectId: {
                enrollmentId: change.enrollmentId,
                classSubjectId: choice.classSubjectId,
              },
            },
            data: { role: choice.role },
          });
        }
        if (change.add.length > 0) {
          await tx.studentSubject.createMany({
            data: change.add.map((choice) => ({ enrollmentId: change.enrollmentId, ...choice })),
          });
        }
      }
    }, transactionOptions);
  },
};

// ------------------------------------------------------------ pure helpers

// Checks one student's choices. Returns the problem, or null.
const choiceProblem = (
  choices: readonly Choice[],
  subjects: readonly ChoosableSubject[],
): string | null => {
  const offered = new Map(subjects.map((subject) => [subject.classSubjectId, subject]));
  const seen = new Set<string>();
  for (const choice of choices) {
    const subject = offered.get(choice.classSubjectId);
    if (!subject) return "A chosen subject is not an optional or 4th subject of this class";
    if (seen.has(choice.classSubjectId)) return `${subject.name} is chosen twice`;
    seen.add(choice.classSubjectId);
    if (subject.role === "FOURTH" && choice.role !== "FOURTH") {
      return `${subject.name} can only be taken as the 4th subject`;
    }
  }
  if (choices.filter((choice) => choice.role === "FOURTH").length > 1) {
    return "A student can take only one 4th subject";
  }
  return null;
};

// What to change to go from the saved choices to the wanted ones.
const changeFor = (student: SectionStudent, wanted: readonly Choice[]): ChoiceChange => {
  const before = new Map(student.choices.map((choice) => [choice.classSubjectId, choice.role]));
  const after = new Map(wanted.map((choice) => [choice.classSubjectId, choice.role]));
  return {
    enrollmentId: student.enrollmentId,
    add: wanted.filter((choice) => !before.has(choice.classSubjectId)),
    update: wanted.filter(
      (choice) =>
        before.has(choice.classSubjectId) && before.get(choice.classSubjectId) !== choice.role,
    ),
    remove: student.choices
      .filter((choice) => !after.has(choice.classSubjectId))
      .map((choice) => choice.classSubjectId),
  };
};

const isEmpty = (change: ChoiceChange): boolean =>
  change.add.length === 0 && change.update.length === 0 && change.remove.length === 0;

// Roll numbers sort as numbers when they are numbers, then by name.
const byRoll = (left: SectionStudent, right: SectionStudent): number => {
  const a = left.rollNumber ?? "";
  const b = right.rollNumber ?? "";
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b) && Number(a) !== Number(b)) return Number(a) - Number(b);
  return a.localeCompare(b) || left.name.localeCompare(right.name);
};

// ----------------------------------------------------------------- errors

const error = (status: number, code: string, message: string, details?: unknown) =>
  new AppError(status, message, { code, ...(details === undefined ? {} : { details }) });

const sectionNotFound = () =>
  error(404, "STUDENT_SUBJECT_SECTION_NOT_FOUND", "The requested section was not found");

// ---------------------------------------------------------------- service

type StudentSubjectServiceOptions = Readonly<{
  repository?: StudentSubjectRepository;
  audit?: AuditServiceOptions;
}>;

const createStudentSubjectService = (options: StudentSubjectServiceOptions = {}) => {
  const repository = options.repository ?? prismaStudentSubjectRepository;

  const loadSection = async (branchId: string, sectionId: string): Promise<SectionRef> => {
    const section = await repository.findSection(sectionId);
    if (!section || section.branchId !== branchId) throw sectionNotFound();
    return section;
  };

  const listOptions = (branchId: string) => repository.findOptions(branchId);

  const getSection = async (branchId: string, sectionId: string): Promise<SectionChoices> => {
    const section = await loadSection(branchId, sectionId);
    const [subjects, students] = await Promise.all([
      repository.findChoosable(section),
      repository.findStudents(section),
    ]);
    const marked = await repository.findMarked(section, subjects);
    return {
      section: {
        id: section.id,
        name: section.name,
        className: section.className,
        academicYearId: section.academicYearId,
      },
      subjects,
      students: [...students].sort(byRoll).map((student) => ({
        ...student,
        markedClassSubjectIds: marked.get(student.studentId) ?? [],
      })),
    };
  };

  // Replaces the choices of the students sent; students not sent keep theirs.
  const saveSection = async (
    branchId: string,
    sectionId: string,
    input: readonly StudentChoicesInput[],
    context: AuditContext,
  ): Promise<SectionChoices> => {
    const current = await getSection(branchId, sectionId);
    const students = new Map(current.students.map((student) => [student.enrollmentId, student]));
    const problems: { enrollmentId: string; message: string }[] = [];
    const changes: ChoiceChange[] = [];

    for (const entry of input) {
      const student = students.get(entry.enrollmentId);
      if (!student) {
        problems.push({
          enrollmentId: entry.enrollmentId,
          message: "The student is not active in this section",
        });
        continue;
      }
      const problem = choiceProblem(entry.choices, current.subjects);
      if (problem) {
        problems.push({ enrollmentId: entry.enrollmentId, message: `${student.name}: ${problem}` });
        continue;
      }
      const change = changeFor(student, entry.choices);
      const lost = change.remove.filter((id) => student.markedClassSubjectIds.includes(id));
      if (lost.length > 0) {
        const names = current.subjects
          .filter((subject) => lost.includes(subject.classSubjectId))
          .map((subject) => subject.name)
          .join(", ");
        problems.push({
          enrollmentId: entry.enrollmentId,
          message: `${student.name}: already has marks in ${names}, so it cannot be removed`,
        });
        continue;
      }
      if (!isEmpty(change)) changes.push(change);
    }

    if (problems.length > 0) {
      throw error(
        422,
        "STUDENT_SUBJECT_INVALID",
        problems[0]?.message ?? "Some choices are not valid",
        problems,
      );
    }
    if (changes.length === 0) return current;

    await repository.apply(changes);
    const names = new Map(
      current.subjects.map((subject) => [subject.classSubjectId, subject.name]),
    );
    await recordAuditEvent(
      {
        ...context,
        action: "STUDENT_SUBJECTS_SAVED",
        module: "students",
        branchId,
        entityType: "Section",
        entityId: sectionId,
        afterData: {
          class: current.section.className,
          section: current.section.name,
          students: changes.map((change) => ({
            student: students.get(change.enrollmentId)?.name,
            added: change.add.map(
              (choice) => `${names.get(choice.classSubjectId)} (${choice.role})`,
            ),
            changed: change.update.map(
              (choice) => `${names.get(choice.classSubjectId)} (${choice.role})`,
            ),
            removed: change.remove.map((id) => names.get(id)),
          })),
        },
      },
      options.audit,
    );
    return getSection(branchId, sectionId);
  };

  return { getSection, listOptions, saveSection };
};

const studentSubjectService = createStudentSubjectService();

export type { StudentSubjectServiceOptions };
export {
  changeFor,
  choiceProblem,
  createStudentSubjectService,
  prismaStudentSubjectRepository,
  studentSubjectService,
};

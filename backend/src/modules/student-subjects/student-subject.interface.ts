// Student subject choice types. See docs/STUDENT_SUBJECTS.md.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type SubjectRole = "COMPULSORY" | "OPTIONAL" | "FOURTH";
// How a student takes a chosen subject: as a main subject or as the 4th subject.
type ChoiceRole = "OPTIONAL" | "FOURTH";

type SectionRef = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  classId: string;
  name: string;
  className: string;
}>;

type ChoosableSubject = Readonly<{
  classSubjectId: string;
  subjectId: string;
  name: string;
  code: string | null;
  // OPTIONAL: may be taken as a main subject or as the 4th subject.
  // FOURTH: may be taken only as the 4th subject.
  role: "OPTIONAL" | "FOURTH";
}>;

type Choice = Readonly<{ classSubjectId: string; role: ChoiceRole }>;

type SectionStudent = Readonly<{
  enrollmentId: string;
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  choices: readonly Choice[];
}>;

type OptionsRecord = Readonly<{
  years: readonly Readonly<{ id: string; name: string; isCurrent: boolean }>[];
  sections: readonly Readonly<{
    id: string;
    name: string;
    academicYearId: string;
    class: Readonly<{ id: string; name: string; displayOrder: number }>;
  }>[];
}>;

type SectionChoices = Readonly<{
  section: Readonly<{ id: string; name: string; className: string; academicYearId: string }>;
  subjects: readonly ChoosableSubject[];
  students: readonly (SectionStudent & { markedClassSubjectIds: readonly string[] })[];
}>;

type StudentChoicesInput = Readonly<{ enrollmentId: string; choices: readonly Choice[] }>;

type ChoiceChange = Readonly<{
  enrollmentId: string;
  add: readonly Choice[];
  update: readonly Choice[];
  remove: readonly string[];
}>;

type StudentSubjectRepository = Readonly<{
  findOptions(branchId: string): Promise<OptionsRecord>;
  findSection(sectionId: string): Promise<SectionRef | null>;
  findChoosable(section: SectionRef): Promise<readonly ChoosableSubject[]>;
  findStudents(section: SectionRef): Promise<readonly SectionStudent[]>;
  // Class subjects each student already has marks in (any exam of the year).
  findMarked(
    section: SectionRef,
    subjects: readonly ChoosableSubject[],
  ): Promise<ReadonlyMap<string, readonly string[]>>;
  apply(changes: readonly ChoiceChange[]): Promise<void>;
}>;

export type {
  AuditContext,
  Choice,
  ChoiceChange,
  ChoiceRole,
  ChoosableSubject,
  OptionsRecord,
  SectionChoices,
  SectionRef,
  SectionStudent,
  StudentChoicesInput,
  StudentSubjectRepository,
  SubjectRole,
};

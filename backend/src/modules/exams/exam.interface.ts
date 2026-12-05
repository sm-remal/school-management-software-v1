// Exam setup (Phase 7.1) types: semesters, exam types and exams.
// See docs/EXAMS.md.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type RecordStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type ExamStatus = "DRAFT" | "SCHEDULED" | "ONGOING" | "COMPLETED" | "PUBLISHED" | "CANCELLED";

// Statuses that step 7.1 lets a user set by hand. The others are reached by
// later steps (marks entry and results).
type ManualExamStatus = "DRAFT" | "SCHEDULED" | "CANCELLED";

type AcademicYearRef = Readonly<{
  id: string;
  branchId: string;
  name: string;
  status: RecordStatus;
  startDate: Date;
  endDate: Date;
}>;

// ---------------------------------------------------------------- semesters

type SemesterRow = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  name: string;
  sequence: number;
  startDate: Date | null;
  endDate: Date | null;
  examCount: number;
}>;

type SemesterRecord = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  name: string;
  sequence: number;
  startDate: string | null;
  endDate: string | null;
  examCount: number;
}>;

type CreateSemesterInput = Readonly<{
  academicYearId: string;
  name: string;
  sequence: number;
  startDate?: Date | null | undefined;
  endDate?: Date | null | undefined;
}>;

type UpdateSemesterInput = Readonly<{
  name?: string | undefined;
  sequence?: number | undefined;
  startDate?: Date | null | undefined;
  endDate?: Date | null | undefined;
}>;

type SemesterCreateData = Readonly<{
  branchId: string;
  academicYearId: string;
  name: string;
  sequence: number;
  startDate: Date | null;
  endDate: Date | null;
}>;

type SemesterUpdateData = Partial<
  Readonly<{ name: string; sequence: number; startDate: Date | null; endDate: Date | null }>
>;

type ExamDateRange = Readonly<{ startDate: Date | null; endDate: Date | null }>;

type SemesterRepository = Readonly<{
  findAcademicYear(academicYearId: string): Promise<AcademicYearRef | null>;
  findMany(academicYearId: string): Promise<readonly SemesterRow[]>;
  findById(semesterId: string): Promise<SemesterRow | null>;
  findExamDates(semesterId: string): Promise<readonly ExamDateRange[]>;
  create(data: SemesterCreateData): Promise<SemesterRow>;
  update(semesterId: string, data: SemesterUpdateData): Promise<SemesterRow>;
  delete(semesterId: string): Promise<void>;
}>;

// --------------------------------------------------------------- exam types

type ExamTypeRecord = Readonly<{
  id: string;
  branchId: string | null;
  name: string;
  code: string;
  status: RecordStatus;
  isGlobal: boolean;
}>;

type ExamTypeRow = Omit<ExamTypeRecord, "isGlobal">;

type CreateExamTypeInput = Readonly<{ name: string; code: string }>;
type UpdateExamTypeInput = Readonly<{
  name?: string | undefined;
  status?: "ACTIVE" | "INACTIVE" | undefined;
}>;

type ExamTypeRepository = Readonly<{
  findMany(branchId: string): Promise<readonly ExamTypeRow[]>;
  findById(examTypeId: string): Promise<ExamTypeRow | null>;
  findByCode(branchId: string, code: string): Promise<ExamTypeRow | null>;
  create(data: Readonly<{ branchId: string; name: string; code: string }>): Promise<ExamTypeRow>;
  update(
    examTypeId: string,
    data: Partial<Readonly<{ name: string; status: RecordStatus }>>,
  ): Promise<ExamTypeRow>;
}>;

// -------------------------------------------------------------------- exams

type NamedRef = Readonly<{ id: string; name: string }>;

type ExamRow = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  semesterId: string | null;
  classId: string;
  examTypeId: string;
  name: string;
  startDate: Date | null;
  endDate: Date | null;
  status: ExamStatus;
  createdAt: Date;
  academicYear: NamedRef;
  semester: (NamedRef & { sequence: number }) | null;
  class: NamedRef & { displayOrder: number };
  examType: NamedRef & { code: string };
  subjectCount: number;
}>;

type ExamRecord = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  semesterId: string | null;
  classId: string;
  examTypeId: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  status: ExamStatus;
  createdAt: Date;
  academicYear: NamedRef;
  semester: (NamedRef & { sequence: number }) | null;
  class: NamedRef;
  examType: NamedRef & { code: string };
  subjectCount: number;
}>;

type ExamFilters = Readonly<{
  academicYearId: string;
  semesterId?: string | undefined;
  classId?: string | undefined;
  status?: ExamStatus | undefined;
}>;

type CreateExamInput = Readonly<{
  academicYearId: string;
  semesterId?: string | null | undefined;
  examTypeId: string;
  name: string;
  classIds: readonly string[];
  startDate?: Date | null | undefined;
  endDate?: Date | null | undefined;
}>;

type UpdateExamInput = Readonly<{
  name?: string | undefined;
  semesterId?: string | null | undefined;
  examTypeId?: string | undefined;
  startDate?: Date | null | undefined;
  endDate?: Date | null | undefined;
}>;

type ExamCreateData = Readonly<{
  branchId: string;
  academicYearId: string;
  semesterId: string | null;
  classId: string;
  examTypeId: string;
  name: string;
  startDate: Date | null;
  endDate: Date | null;
}>;

type ExamUpdateData = Partial<
  Readonly<{
    name: string;
    semesterId: string | null;
    examTypeId: string;
    startDate: Date | null;
    endDate: Date | null;
    status: ExamStatus;
  }>
>;

type ClassRef = Readonly<{ id: string; branchId: string; name: string; status: RecordStatus }>;

type SemesterRef = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  name: string;
  startDate: Date | null;
  endDate: Date | null;
}>;

type ExamRepository = Readonly<{
  findAcademicYear(academicYearId: string): Promise<AcademicYearRef | null>;
  findSemester(semesterId: string): Promise<SemesterRef | null>;
  findExamType(examTypeId: string): Promise<ExamTypeRow | null>;
  findClasses(classIds: readonly string[]): Promise<readonly ClassRef[]>;
  findNameClashes(
    academicYearId: string,
    classIds: readonly string[],
    name: string,
    exceptExamId?: string,
  ): Promise<readonly string[]>;
  findMany(branchId: string, filters: ExamFilters): Promise<readonly ExamRow[]>;
  findById(examId: string): Promise<ExamRow | null>;
  countDependents(examId: string): Promise<number>;
  // Subjects of the exam with their dates (for scheduling and date changes).
  findSubjectDates(
    examId: string,
  ): Promise<readonly Readonly<{ name: string; examDate: Date | null }>[]>;
  createMany(data: readonly ExamCreateData[]): Promise<readonly ExamRow[]>;
  update(examId: string, data: ExamUpdateData): Promise<ExamRow>;
  delete(examId: string): Promise<void>;
}>;

// ------------------------------------------------------------ exam subjects

type SubjectRole = "COMPULSORY" | "OPTIONAL" | "FOURTH";

// What the exam-subject checks need to know about the exam.
type ExamContext = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  classId: string;
  name: string;
  status: ExamStatus;
  startDate: Date | null;
  endDate: Date | null;
  className: string;
  yearStartDate: Date;
  yearEndDate: Date;
}>;

type ClassSubjectRef = Readonly<{
  subjectId: string;
  name: string;
  code: string;
  role: SubjectRole;
  status: RecordStatus;
}>;

type ExamSubjectRow = Readonly<{
  id: string;
  examId: string;
  subjectId: string;
  examDate: Date | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  cqFullMarks: number | null;
  mcqFullMarks: number | null;
  fullMarks: number | null;
  passMarks: number | null;
  subject: Readonly<{ id: string; name: string; code: string }>;
}>;

type ExamSubjectRecord = Readonly<{
  id: string;
  examId: string;
  subjectId: string;
  subject: Readonly<{ id: string; name: string; code: string }>;
  role: SubjectRole | null;
  examDate: string | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  cqFullMarks: number | null;
  mcqFullMarks: number | null;
  fullMarks: number | null;
  passMarks: number | null;
}>;

type ExamSubjectList = Readonly<{
  exam: Readonly<{
    id: string;
    name: string;
    status: ExamStatus;
    startDate: string | null;
    endDate: string | null;
    class: NamedRef;
  }>;
  subjects: readonly ExamSubjectRecord[];
  // Class subjects (for the exam's year) that are not in the exam yet.
  notAdded: readonly Readonly<{
    subjectId: string;
    name: string;
    code: string;
    role: SubjectRole;
  }>[];
}>;

type ExamSubjectMarks = Readonly<{
  cqFullMarks: number;
  mcqFullMarks?: number | null | undefined;
  passMarks?: number | undefined;
}>;

type ExamSubjectSchedule = Readonly<{
  examDate?: Date | null | undefined;
  startTime?: string | null | undefined;
  endTime?: string | null | undefined;
  room?: string | null | undefined;
}>;

type AddExamSubjectInput = ExamSubjectMarks & ExamSubjectSchedule & Readonly<{ subjectId: string }>;

type UpdateExamSubjectInput = ExamSubjectSchedule &
  Readonly<{
    cqFullMarks?: number | undefined;
    mcqFullMarks?: number | null | undefined;
    passMarks?: number | undefined;
  }>;

type ExamSubjectData = Readonly<{
  examDate: Date | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  cqFullMarks: number;
  mcqFullMarks: number | null;
  fullMarks: number;
  passMarks: number;
}>;

type ExamSubjectRepository = Readonly<{
  findExam(examId: string): Promise<ExamContext | null>;
  findClassSubjects(academicYearId: string, classId: string): Promise<readonly ClassSubjectRef[]>;
  findMany(examId: string): Promise<readonly ExamSubjectRow[]>;
  findById(examSubjectId: string): Promise<ExamSubjectRow | null>;
  countMarks(examId: string, subjectId: string): Promise<number>;
  createMany(
    examId: string,
    rows: readonly (ExamSubjectData & { subjectId: string })[],
  ): Promise<readonly ExamSubjectRow[]>;
  update(examSubjectId: string, data: Partial<ExamSubjectData>): Promise<ExamSubjectRow>;
  delete(examSubjectId: string): Promise<void>;
}>;

// ----------------------------------------------------------- grading scales

// A band covers percentages from minPercent up to the next band's minPercent.
type GradeBandInput = Readonly<{ grade: string; minPercent: number; gradePoint: number }>;
type GradeBand = GradeBandInput & Readonly<{ maxPercent: number }>;

type GradingScaleRow = Readonly<{
  id: string;
  name: string;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
  bands: readonly GradeBand[];
  resultCount: number;
}>;

type GradingScaleRecord = Readonly<{
  id: string;
  name: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  isCurrent: boolean;
  inUse: boolean;
  bands: readonly GradeBand[];
}>;

type CreateGradingScaleInput = Readonly<{
  name: string;
  effectiveFrom: Date;
  bands: readonly GradeBandInput[];
}>;

type UpdateGradingScaleInput = Readonly<{
  name?: string | undefined;
  bands?: readonly GradeBandInput[] | undefined;
}>;

type GradingScaleRepository = Readonly<{
  // Organization-wide scales only (no branch, class, group or medium).
  findMany(): Promise<readonly GradingScaleRow[]>;
  // Closes `close` (sets its effectiveTo) and creates the new version together.
  create(
    data: Readonly<{ name: string; effectiveFrom: Date; bands: readonly GradeBand[] }>,
    close: Readonly<{ id: string; effectiveTo: Date }> | null,
  ): Promise<GradingScaleRow>;
  update(
    scaleId: string,
    data: Readonly<{ name?: string; bands?: readonly GradeBand[] }>,
  ): Promise<GradingScaleRow>;
  // Deletes the version and reopens `reopenId` (clears its effectiveTo) together.
  delete(scaleId: string, reopenId: string | null): Promise<void>;
}>;

export type {
  AcademicYearRef,
  AddExamSubjectInput,
  AuditContext,
  ClassRef,
  ClassSubjectRef,
  CreateExamInput,
  CreateExamTypeInput,
  CreateGradingScaleInput,
  CreateSemesterInput,
  ExamContext,
  ExamCreateData,
  ExamDateRange,
  ExamFilters,
  ExamRecord,
  ExamRepository,
  ExamRow,
  ExamStatus,
  ExamSubjectData,
  ExamSubjectList,
  ExamSubjectMarks,
  ExamSubjectRecord,
  ExamSubjectRepository,
  ExamSubjectRow,
  ExamTypeRecord,
  ExamTypeRepository,
  ExamTypeRow,
  ExamUpdateData,
  GradeBand,
  GradeBandInput,
  GradingScaleRecord,
  GradingScaleRepository,
  GradingScaleRow,
  ManualExamStatus,
  NamedRef,
  RecordStatus,
  SemesterCreateData,
  SemesterRecord,
  SemesterRef,
  SemesterRepository,
  SemesterRow,
  SemesterUpdateData,
  SubjectRole,
  UpdateExamInput,
  UpdateExamSubjectInput,
  UpdateExamTypeInput,
  UpdateGradingScaleInput,
  UpdateSemesterInput,
};

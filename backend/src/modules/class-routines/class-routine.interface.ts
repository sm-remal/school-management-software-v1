const daysOfWeek = [
  "SATURDAY",
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
] as const;

type DayOfWeek = (typeof daysOfWeek)[number];

type ClassRoutineRecord = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  periodId: string;
  dayOfWeek: DayOfWeek;
  teacherEmployeeId: string | null;
  room: string | null;
  subject: Readonly<{ id: string; name: string; code: string }>;
  period: Readonly<{
    id: string;
    name: string;
    periodNo: number;
    startTime: string;
    endTime: string;
  }>;
  teacher: Readonly<{ id: string; employeeNo: string; fullName: string; status: string }> | null;
  section: Readonly<{ id: string; name: string; class: Readonly<{ id: string; name: string }> }>;
  academicYear: Readonly<{ id: string; name: string }>;
}>;

type ClassRoutineListFilters = Readonly<{
  sectionId?: string | undefined;
  employeeId?: string | undefined;
  academicYearId?: string | undefined;
}>;

type CreateClassRoutineInput = Readonly<{
  branchId: string;
  sectionId: string;
  dayOfWeek: DayOfWeek;
  periodId: string;
  subjectId: string;
  teacherEmployeeId?: string | null | undefined;
  room?: string | null | undefined;
}>;

type UpdateClassRoutineInput = Readonly<{
  subjectId?: string | undefined;
  teacherEmployeeId?: string | null | undefined;
  room?: string | null | undefined;
}>;

type ClassRoutineCreateData = Readonly<{
  branchId: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  periodId: string;
  dayOfWeek: DayOfWeek;
  teacherEmployeeId: string | null;
  room: string | null;
}>;

type ClassRoutineUpdateData = Partial<
  Pick<ClassRoutineCreateData, "subjectId" | "teacherEmployeeId" | "room">
>;

type RoutineSection = Readonly<{
  branchId: string;
  classId: string;
  academicYearId: string;
  status: string;
  academicYearStatus: string;
}>;
type RoutinePeriod = Readonly<{ branchId: string; isBreak: boolean }>;
type RoutineSubject = Readonly<{ branchId: string; status: string }>;
type RoutineEmployee = Readonly<{ branchId: string; status: string; employeeType: string }>;

type RoutineSlot = Readonly<{
  academicYearId: string;
  dayOfWeek: DayOfWeek;
  periodId: string;
  excludeRoutineId?: string | undefined;
}>;

// A routine entry already occupying a slot, described for the conflict message.
type RoutineConflict = Readonly<{ id: string; className: string; sectionName: string }>;

type ClassRoutineAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type ClassRoutineRepository = Readonly<{
  findMany(
    branchId: string,
    filters: ClassRoutineListFilters,
  ): Promise<readonly ClassRoutineRecord[]>;
  findById(routineId: string): Promise<ClassRoutineRecord | null>;
  findSection(sectionId: string): Promise<RoutineSection | null>;
  findPeriod(periodId: string): Promise<RoutinePeriod | null>;
  findSubject(subjectId: string): Promise<RoutineSubject | null>;
  isSubjectOfferedInClass(
    classId: string,
    subjectId: string,
    academicYearId: string,
  ): Promise<boolean>;
  findEmployee(employeeId: string): Promise<RoutineEmployee | null>;
  findSectionSlot(sectionId: string, slot: RoutineSlot): Promise<RoutineConflict | null>;
  findTeacherSlot(employeeId: string, slot: RoutineSlot): Promise<RoutineConflict | null>;
  create(data: ClassRoutineCreateData): Promise<ClassRoutineRecord>;
  update(routineId: string, data: ClassRoutineUpdateData): Promise<ClassRoutineRecord>;
  delete(routineId: string): Promise<void>;
}>;

// ------------------------------------------------- substitutes (task 6.3)

type RoutineTeacher = Readonly<{ id: string; employeeNo: string; fullName: string }>;

// Why a teacher is away on a date: an approved leave request, or the staff
// attendance sheet (Absent, or Leave without a request).
type TeacherAbsence = Readonly<{
  employeeId: string;
  reason: "ON_LEAVE" | "ABSENT";
  leaveType: string | null;
}>;

// A one-day substitute entry (a ClassRoutine row with substituteDate set).
type SubstituteRecord = Readonly<{
  id: string;
  branchId: string;
  sectionId: string;
  periodId: string;
  substituteDate: Date;
  teacher: RoutineTeacher | null;
  substituteFor: RoutineTeacher | null;
}>;

// A regular routine entry plus what is needed to check it on a date.
type RoutineContext = Readonly<{
  routine: ClassRoutineRecord;
  sectionStatus: string;
  yearStatus: string;
  yearStart: Date;
  yearEnd: Date;
}>;

type SubstituteCreateData = Readonly<{
  branchId: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  subjectId: string;
  periodId: string;
  dayOfWeek: DayOfWeek;
  room: string | null;
  teacherEmployeeId: string;
  substituteForEmployeeId: string | null;
  substituteDate: Date;
}>;

type SubstituteRepository = Readonly<{
  // Regular entries on the weekday, in active academic years and sections
  // whose year covers the date.
  findDayRoutines(
    branchId: string,
    dayOfWeek: DayOfWeek,
    date: Date,
  ): Promise<readonly ClassRoutineRecord[]>;
  findSubstitutes(branchId: string, date: Date): Promise<readonly SubstituteRecord[]>;
  findSubstitute(substituteId: string): Promise<SubstituteRecord | null>;
  findAbsences(branchId: string, date: Date): Promise<readonly TeacherAbsence[]>;
  findActiveTeachers(branchId: string): Promise<readonly RoutineTeacher[]>;
  findRoutineContext(routineId: string): Promise<RoutineContext | null>;
  findEmployee(employeeId: string): Promise<RoutineEmployee | null>;
  create(data: SubstituteCreateData): Promise<SubstituteRecord>;
  delete(substituteId: string): Promise<void>;
}>;

export type {
  ClassRoutineAuditContext,
  ClassRoutineCreateData,
  ClassRoutineListFilters,
  ClassRoutineRecord,
  ClassRoutineRepository,
  ClassRoutineUpdateData,
  CreateClassRoutineInput,
  DayOfWeek,
  RoutineConflict,
  RoutineContext,
  RoutineEmployee,
  RoutinePeriod,
  RoutineSection,
  RoutineSlot,
  RoutineSubject,
  RoutineTeacher,
  SubstituteCreateData,
  SubstituteRecord,
  SubstituteRepository,
  TeacherAbsence,
  UpdateClassRoutineInput,
};
export { daysOfWeek };

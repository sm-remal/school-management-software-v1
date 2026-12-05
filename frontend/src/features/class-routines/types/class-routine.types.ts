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

type ClassRoutine = Readonly<{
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

type CreateClassRoutineInput = Readonly<{
  sectionId: string;
  dayOfWeek: DayOfWeek;
  periodId: string;
  subjectId: string;
  teacherEmployeeId: string | null;
  room: string | null;
}>;

type UpdateClassRoutineInput = Readonly<{
  subjectId: string;
  teacherEmployeeId: string | null;
  room: string | null;
}>;

// ------------------------------------------------- substitutes (task 6.3)

type RoutineTeacher = Readonly<{ id: string; employeeNo: string; fullName: string }>;
type TeacherAbsence = Readonly<{ reason: "ON_LEAVE" | "ABSENT"; leaveType: string | null }>;

type SubstituteSlot = Readonly<{
  routineId: string;
  period: ClassRoutine["period"];
  class: Readonly<{ id: string; name: string }>;
  section: Readonly<{ id: string; name: string }>;
  subject: Readonly<{ id: string; name: string; code: string }>;
  room: string | null;
  teacher: RoutineTeacher | null;
  teacherAbsence: TeacherAbsence | null;
  substitute: Readonly<{ id: string; teacher: RoutineTeacher | null }> | null;
  needsCover: boolean;
}>;

type SubstituteDay = Readonly<{
  date: string;
  dayOfWeek: DayOfWeek;
  isHoliday: boolean;
  holidays: readonly string[];
  canAssign: boolean;
  absentTeachers: readonly (TeacherAbsence & Readonly<{ teacher: RoutineTeacher }>)[];
  summary: Readonly<{ classes: number; needsCover: number; covered: number }>;
  slots: readonly SubstituteSlot[];
}>;

type AvailableTeacher = Readonly<{
  teacher: RoutineTeacher;
  available: boolean;
  reason: string | null;
  classesThatDay: number;
}>;

type AssignSubstituteInput = Readonly<{ routineId: string; date: string; teacherEmployeeId: string }>;

// Today's date in Dhaka as YYYY-MM-DD.
const dhakaToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);

const absenceLabel = (absence: TeacherAbsence): string =>
  absence.reason === "ABSENT" ? "Absent" : absence.leaveType ? `On leave (${absence.leaveType})` : "On leave";

// The option text in the substitute picker.
const teacherOptionLabel = (row: AvailableTeacher): string =>
  `${row.teacher.fullName} (${row.teacher.employeeNo}) — ${
    row.available
      ? `${row.classesThatDay} ${row.classesThatDay === 1 ? "class" : "classes"} that day`
      : (row.reason ?? "Not available")
  }`;

export { absenceLabel, daysOfWeek, dhakaToday, teacherOptionLabel };
export type {
  AssignSubstituteInput,
  AvailableTeacher,
  ClassRoutine,
  CreateClassRoutineInput,
  DayOfWeek,
  RoutineTeacher,
  SubstituteDay,
  SubstituteSlot,
  TeacherAbsence,
  UpdateClassRoutineInput,
};

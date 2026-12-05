type TeacherAssignment = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  employeeId: string;
  sectionId: string;
  subjectId: string;
  employee: Readonly<{ id: string; employeeNo: string; fullName: string; status: string }>;
  subject: Readonly<{ id: string; name: string; code: string }>;
  section: Readonly<{ id: string; name: string; class: Readonly<{ id: string; name: string }> }>;
  academicYear: Readonly<{ id: string; name: string }>;
}>;

type AssignableTeacher = Readonly<{ id: string; employeeNo: string; fullName: string }>;

type TeacherAssignmentInput = Readonly<{
  sectionId: string;
  subjectId: string;
  employeeId: string;
}>;

export type { AssignableTeacher, TeacherAssignment, TeacherAssignmentInput };

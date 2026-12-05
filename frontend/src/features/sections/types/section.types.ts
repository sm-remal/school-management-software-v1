type SectionStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type Section = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  classId: string;
  name: string;
  code: string | null;
  capacity: number | null;
  status: SectionStatus;
  classTeacher: SectionClassTeacher | null;
}>;

type SectionClassTeacher = Readonly<{
  id: string;
  employeeNo: string;
  fullName: string;
  status: string;
}>;

type SectionInput = Readonly<{
  academicYearId: string;
  classId: string;
  name: string;
  code?: string | null;
  capacity?: number | null;
}>;

export type { Section, SectionClassTeacher, SectionInput, SectionStatus };

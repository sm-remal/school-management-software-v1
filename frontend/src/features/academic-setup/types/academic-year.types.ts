type AcademicYearStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type AcademicYear = Readonly<{
  id: string;
  branchId: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: AcademicYearStatus;
}>;

type CreateAcademicYearInput = Readonly<{
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}>;

type UpdateAcademicYearInput = Readonly<{
  name?: string;
  startDate?: string;
  endDate?: string;
}>;

export type { AcademicYear, AcademicYearStatus, CreateAcademicYearInput, UpdateAcademicYearInput };

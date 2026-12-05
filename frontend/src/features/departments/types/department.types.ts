type DepartmentStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type Department = Readonly<{
  id: string;
  branchId: string;
  name: string;
  status: DepartmentStatus;
}>;

type DepartmentInput = Readonly<{ name: string }>;

export type { Department, DepartmentInput, DepartmentStatus };

type DesignationStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type Designation = Readonly<{
  id: string;
  branchId: string;
  name: string;
  status: DesignationStatus;
}>;

type DesignationInput = Readonly<{ name: string }>;

export type { Designation, DesignationInput, DesignationStatus };

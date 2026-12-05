type BranchStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type Branch = Readonly<{
  id: string;
  organizationId: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  isHeadOffice: boolean;
  status: BranchStatus;
  createdAt: string;
  updatedAt: string;
}>;

type CreateBranchInput = Readonly<{
  code: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
}>;

type UpdateBranchInput = Readonly<{
  name?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
}>;

export type { Branch, BranchStatus, CreateBranchInput, UpdateBranchInput };

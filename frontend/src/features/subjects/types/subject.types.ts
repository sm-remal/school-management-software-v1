type SubjectStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type Subject = Readonly<{
  id: string;
  branchId: string;
  name: string;
  code: string;
  abbreviation: string | null;
  description: string | null;
  isHifz: boolean;
  status: SubjectStatus;
}>;

type SubjectInput = Readonly<{
  name: string;
  code: string;
  abbreviation?: string | null;
  description?: string | null;
  isHifz: boolean;
}>;

export type { Subject, SubjectInput, SubjectStatus };

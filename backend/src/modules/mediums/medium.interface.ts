type MediumStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type MediumRecord = Readonly<{
  id: string;
  name: string;
  code: string;
  status: MediumStatus;
}>;

type MediumInput = Readonly<{
  name: string;
  code: string;
}>;

type MediumAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type { MediumAuditContext, MediumInput, MediumRecord, MediumStatus };

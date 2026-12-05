type GroupStreamStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type GroupStreamRecord = Readonly<{
  id: string;
  name: string;
  code: string;
  description: string | null;
  status: GroupStreamStatus;
}>;

type GroupStreamInput = Readonly<{
  name: string;
  code: string;
  description?: string | null | undefined;
}>;

type UpdateGroupStreamInput = Readonly<{
  name?: string | undefined;
  code?: string | undefined;
  description?: string | null | undefined;
}>;

type GroupStreamAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  GroupStreamAuditContext,
  GroupStreamInput,
  GroupStreamRecord,
  GroupStreamStatus,
  UpdateGroupStreamInput,
};

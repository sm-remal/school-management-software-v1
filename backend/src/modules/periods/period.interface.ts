type PeriodRecord = Readonly<{
  id: string;
  branchId: string;
  name: string;
  periodNo: number;
  startTime: string;
  endTime: string;
  isBreak: boolean;
}>;

type CreatePeriodInput = Readonly<{
  branchId: string;
  name: string;
  periodNo: number;
  startTime: string;
  endTime: string;
  isBreak?: boolean | undefined;
}>;

type UpdatePeriodInput = Readonly<{
  name?: string | undefined;
  periodNo?: number | undefined;
  startTime?: string | undefined;
  endTime?: string | undefined;
  isBreak?: boolean | undefined;
}>;

type PeriodCreateData = Readonly<{
  branchId: string;
  name: string;
  periodNo: number;
  startTime: string;
  endTime: string;
  isBreak: boolean;
}>;

type PeriodUpdateData = Partial<Omit<PeriodCreateData, "branchId">>;

type PeriodAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type PeriodRepository = Readonly<{
  findMany(branchId: string): Promise<readonly PeriodRecord[]>;
  findById(periodId: string): Promise<PeriodRecord | null>;
  countRoutines(periodId: string): Promise<number>;
  create(data: PeriodCreateData): Promise<PeriodRecord>;
  update(periodId: string, data: PeriodUpdateData): Promise<PeriodRecord>;
  delete(periodId: string): Promise<void>;
}>;

export type {
  CreatePeriodInput,
  PeriodAuditContext,
  PeriodCreateData,
  PeriodRecord,
  PeriodRepository,
  PeriodUpdateData,
  UpdatePeriodInput,
};

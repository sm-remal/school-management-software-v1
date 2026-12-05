type ShiftStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type ShiftDay = "SATURDAY" | "SUNDAY" | "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY";

type ShiftRecord = Readonly<{
  id: string;
  branchId: string;
  name: string;
  code: string;
  workingDays: readonly ShiftDay[];
  offDays: readonly ShiftDay[];
  startTime: string | null;
  endTime: string | null;
  lateAfter: string | null;
  earlyLeaveBefore: string | null;
  status: ShiftStatus;
}>;

type CreateShiftInput = Readonly<{
  branchId: string;
  name: string;
  code: string;
  workingDays: readonly ShiftDay[];
  offDays: readonly ShiftDay[];
  startTime?: string | null | undefined;
  endTime?: string | null | undefined;
  lateAfter?: string | null | undefined;
  earlyLeaveBefore?: string | null | undefined;
}>;

type UpdateShiftInput = Readonly<{
  name?: string | undefined;
  code?: string | undefined;
  workingDays?: readonly ShiftDay[] | undefined;
  offDays?: readonly ShiftDay[] | undefined;
  startTime?: string | null | undefined;
  endTime?: string | null | undefined;
  lateAfter?: string | null | undefined;
  earlyLeaveBefore?: string | null | undefined;
}>;

type ShiftAuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  CreateShiftInput,
  ShiftAuditContext,
  ShiftDay,
  ShiftRecord,
  ShiftStatus,
  UpdateShiftInput,
};

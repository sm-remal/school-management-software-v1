type ShiftStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type ShiftDay =
  | "SATURDAY"
  | "SUNDAY"
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY";

type Shift = Readonly<{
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

type ShiftInput = Readonly<{
  name: string;
  code: string;
  workingDays: readonly ShiftDay[];
  offDays: readonly ShiftDay[];
  startTime?: string | null;
  endTime?: string | null;
  lateAfter?: string | null;
  earlyLeaveBefore?: string | null;
}>;

export type { Shift, ShiftDay, ShiftInput, ShiftStatus };

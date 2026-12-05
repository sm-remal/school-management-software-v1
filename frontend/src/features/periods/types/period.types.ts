type Period = Readonly<{
  id: string;
  branchId: string;
  name: string;
  periodNo: number;
  startTime: string;
  endTime: string;
  isBreak: boolean;
}>;

type PeriodInput = Readonly<{
  name: string;
  periodNo: number;
  startTime: string;
  endTime: string;
  isBreak: boolean;
}>;

export type { Period, PeriodInput };

type Holiday = Readonly<{
  id: string;
  title: string;
  description: string | null;
  startDate: string;
  endDate: string;
  isRecurring: boolean;
  appliesToStudents: boolean;
  appliesToTeachers: boolean;
  appliesToStaff: boolean;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
}>;

type HolidayYear = Readonly<{ weeklyHolidays: readonly string[]; holidays: readonly Holiday[] }>;

type HolidayInput = Readonly<{
  title: string;
  description: string | null;
  startDate: string;
  endDate: string;
  isRecurring: boolean;
  appliesToStudents: boolean;
  appliesToTeachers: boolean;
  appliesToStaff: boolean;
}>;

type HolidayReason =
  | Readonly<{ type: "WEEKLY"; weekday: string }>
  | Readonly<{ type: "HOLIDAY"; holidayId: string; title: string }>;

type HolidayCheck = Readonly<{ date: string; isHoliday: boolean; reasons: readonly HolidayReason[] }>;

const describeReason = (reason: HolidayReason): string =>
  reason.type === "WEEKLY"
    ? `${reason.weekday.charAt(0)}${reason.weekday.slice(1).toLowerCase()} (weekly holiday)`
    : reason.title;

export { describeReason };
export type { Holiday, HolidayCheck, HolidayInput, HolidayReason, HolidayYear };

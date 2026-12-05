// Holiday calendar (6.1) types. See docs/HOLIDAY_CALENDAR.md.

// ------------------------------------------------- calendar rules (pure)

type WeekdayName =
  | "SUNDAY"
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY";

type Audience = "students" | "teachers" | "staff";

type HolidayRule = Readonly<{
  id: string;
  title: string;
  startDate: Date;
  endDate: Date;
  isRecurring: boolean;
  appliesToStudents: boolean;
  appliesToTeachers: boolean;
  appliesToStaff: boolean;
}>;

type HolidayReason =
  | Readonly<{ type: "WEEKLY"; weekday: WeekdayName }>
  | Readonly<{ type: "HOLIDAY"; holidayId: string; title: string }>;

// ---------------------------------------------------------------- service

type HolidayStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type HolidayRecord = HolidayRule &
  Readonly<{ description: string | null; status: HolidayStatus; createdAt: Date }>;

type HolidayFields = Readonly<{
  title: string;
  description: string | null;
  startDate: Date;
  endDate: Date;
  isRecurring: boolean;
  appliesToStudents: boolean;
  appliesToTeachers: boolean;
  appliesToStaff: boolean;
}>;

type HolidayRepository = Readonly<{
  // Holidays touching the year, plus every recurring holiday.
  findForYear(year: number): Promise<readonly HolidayRecord[]>;
  findById(holidayId: string): Promise<HolidayRecord | null>;
  // Active holidays that may cover the date (one-off covering it, or recurring).
  // Active holidays that may fall between from and to (inclusive; to defaults to from).
  findActiveCandidates(from: Date, to?: Date): Promise<readonly HolidayRule[]>;
  create(fields: HolidayFields): Promise<HolidayRecord>;
  update(holidayId: string, fields: Partial<HolidayFields>): Promise<HolidayRecord>;
  setStatus(holidayId: string, status: "ACTIVE" | "INACTIVE"): Promise<HolidayRecord>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  Audience,
  AuditContext,
  HolidayFields,
  HolidayReason,
  HolidayRecord,
  HolidayRepository,
  HolidayRule,
  HolidayStatus,
  WeekdayName,
};

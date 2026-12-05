import { prisma } from "../../lib/prisma";
import { AppError } from "../../utility/AppError";
import { type AuditServiceOptions, recordAuditEvent } from "../../utility/auditLog";
import { toDateText } from "../../utility/fieldSchemas";
import type { PermissionCode } from "../roles-permissions/permission-catalogue";
import type { AccessScope } from "../users/user.interface";
import { prismaAccessScope } from "../users/user.repository";
import { holidayReasons, WEEKLY_HOLIDAYS } from "./holiday.calendar";
import type {
  Audience,
  AuditContext,
  HolidayFields,
  HolidayReason,
  HolidayRecord,
  HolidayRepository,
} from "./holiday.interface";

const holidaySelect = {
  id: true,
  title: true,
  description: true,
  startDate: true,
  endDate: true,
  isRecurring: true,
  appliesToStudents: true,
  appliesToTeachers: true,
  appliesToStaff: true,
  status: true,
  createdAt: true,
} as const;

// Only organization-wide holidays (branchId null) belong to this calendar.
const organizationHoliday = { branchId: null, isHoliday: true } as const;

const prismaHolidayRepository: HolidayRepository = {
  findForYear: (year) =>
    prisma.calendarEvent.findMany({
      where: {
        ...organizationHoliday,
        OR: [
          {
            startDate: { lte: new Date(Date.UTC(year, 11, 31)) },
            endDate: { gte: new Date(Date.UTC(year, 0, 1)) },
          },
          { isRecurring: true, startDate: { lte: new Date(Date.UTC(year, 11, 31)) } },
        ],
      },
      select: holidaySelect,
      orderBy: [{ startDate: "asc" }],
    }),
  findById: (holidayId) =>
    prisma.calendarEvent.findFirst({
      where: { id: holidayId, ...organizationHoliday },
      select: holidaySelect,
    }),
  findActiveCandidates: (from, to = from) =>
    prisma.calendarEvent.findMany({
      where: {
        ...organizationHoliday,
        status: "ACTIVE",
        OR: [
          { isRecurring: false, startDate: { lte: to }, endDate: { gte: from } },
          { isRecurring: true },
        ],
      },
      select: holidaySelect,
    }),
  create: (fields) =>
    prisma.calendarEvent.create({
      data: { ...fields, ...organizationHoliday, status: "ACTIVE" },
      select: holidaySelect,
    }),
  update: (holidayId, fields) =>
    prisma.calendarEvent.update({ where: { id: holidayId }, data: fields, select: holidaySelect }),
  setStatus: (holidayId, status) =>
    prisma.calendarEvent.update({
      where: { id: holidayId },
      data: { status },
      select: holidaySelect,
    }),
};

const notFound = () =>
  new AppError(404, "The requested holiday was not found", { code: "HOLIDAY_NOT_FOUND" });
const organizationScopeRequired = () =>
  new AppError(
    403,
    "The holiday calendar is organization-wide; only an organization-wide administrator can change it",
    {
      code: "CALENDAR_REQUIRES_ORGANIZATION_SCOPE",
    },
  );
const dateRangeInvalid = () =>
  new AppError(400, "The end date must be on or after the start date", {
    code: "HOLIDAY_DATE_RANGE_INVALID",
  });

type HolidayServiceOptions = Readonly<{
  repository?: HolidayRepository;
  access?: AccessScope;
  audit?: AuditServiceOptions;
}>;

const present = (holiday: HolidayRecord) => ({
  ...holiday,
  startDate: toDateText(holiday.startDate),
  endDate: toDateText(holiday.endDate),
});

const snapshot = (holiday: HolidayRecord) => ({
  title: holiday.title,
  startDate: toDateText(holiday.startDate),
  endDate: toDateText(holiday.endDate),
  isRecurring: holiday.isRecurring,
  status: holiday.status,
});

const createHolidayService = (options: HolidayServiceOptions = {}) => {
  const repository = options.repository ?? prismaHolidayRepository;
  const access = options.access ?? prismaAccessScope;

  const assertOrganizationScope = async (actorId: string, permission: PermissionCode) => {
    if ((await access.scopeFor(actorId, permission)).kind !== "all")
      throw organizationScopeRequired();
  };

  const audit = (
    action: string,
    holidayId: string,
    context: AuditContext,
    data: Readonly<{ beforeData?: object; afterData?: object }>,
  ) =>
    recordAuditEvent(
      {
        ...context,
        action,
        module: "calendar",
        branchId: null,
        entityType: "CalendarEvent",
        entityId: holidayId,
        ...(data.beforeData ? { beforeData: { ...data.beforeData } } : {}),
        ...(data.afterData ? { afterData: { ...data.afterData } } : {}),
      },
      options.audit,
    );

  const listHolidays = async (year: number) => ({
    weeklyHolidays: WEEKLY_HOLIDAYS,
    holidays: (await repository.findForYear(year)).map(present),
  });

  const reasonsOn = async (date: Date, audience: Audience): Promise<HolidayReason[]> =>
    holidayReasons(date, await repository.findActiveCandidates(date), audience);

  const createHoliday = async (actorId: string, fields: HolidayFields, context: AuditContext) => {
    await assertOrganizationScope(actorId, "calendar.create");
    if (fields.endDate < fields.startDate) throw dateRangeInvalid();
    const holiday = await repository.create(fields);
    await audit("HOLIDAY_CREATED", holiday.id, context, { afterData: snapshot(holiday) });
    return present(holiday);
  };

  const updateHoliday = async (
    actorId: string,
    holidayId: string,
    fields: Partial<HolidayFields>,
    context: AuditContext,
  ) => {
    await assertOrganizationScope(actorId, "calendar.update");
    const before = await repository.findById(holidayId);
    if (!before) throw notFound();
    // Partial updates are checked against the stored value of the other bound.
    if ((fields.endDate ?? before.endDate) < (fields.startDate ?? before.startDate))
      throw dateRangeInvalid();
    const after = await repository.update(holidayId, fields);
    await audit("HOLIDAY_UPDATED", holidayId, context, {
      beforeData: snapshot(before),
      afterData: snapshot(after),
    });
    return present(after);
  };

  const setHolidayStatus = async (
    actorId: string,
    holidayId: string,
    status: "ACTIVE" | "INACTIVE",
    context: AuditContext,
  ) => {
    await assertOrganizationScope(
      actorId,
      status === "ACTIVE" ? "calendar.update" : "calendar.deactivate",
    );
    const before = await repository.findById(holidayId);
    if (!before) throw notFound();
    const after = before.status === status ? before : await repository.setStatus(holidayId, status);
    await audit(
      status === "ACTIVE" ? "HOLIDAY_ACTIVATED" : "HOLIDAY_DEACTIVATED",
      holidayId,
      context,
      {
        beforeData: snapshot(before),
        afterData: snapshot(after),
      },
    );
    return present(after);
  };

  return { createHoliday, listHolidays, reasonsOn, setHolidayStatus, updateHoliday };
};

const holidayService = createHolidayService();

export type { HolidayServiceOptions };
export { createHolidayService, holidayService, prismaHolidayRepository };

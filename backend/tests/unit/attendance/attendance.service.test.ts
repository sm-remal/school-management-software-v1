import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  ApprovedLeave,
  AttendanceRepository,
  ExistingRecord,
  RosterEntry,
  SectionContext,
} from "../../../src/modules/attendance/attendance.interface";
import { createAttendanceService } from "../../../src/modules/attendance/attendance.service";
import type { HolidayReason } from "../../../src/modules/holidays/holiday.calendar";
import type { BranchScope } from "../../../src/modules/roles-permissions/branch-access.repository";
import type { SmsHooks } from "../../../src/modules/sms/sms.interface";
import { noSmsHooks } from "../../../src/modules/sms/sms.notify";
import type { AccessScope } from "../../../src/modules/users/user.interface";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const otherBranch = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const sectionId = "0b6c3a51-6a55-4d0f-9d71-8f0d1c2b3a11";
const actorId = "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a";
const studentA = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";
const studentB = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";
const context = { actorId, requestId: "r1", ipAddress: "127.0.0.1", userAgent: "Vitest" };

const section = (overrides: Partial<SectionContext> = {}): SectionContext => ({
  id: sectionId,
  branchId: mugdaId,
  name: "A",
  status: "ACTIVE",
  className: "Two",
  academicYear: {
    name: "2026",
    status: "ACTIVE",
    startDate: day("2026-01-01"),
    endDate: day("2026-12-31"),
  },
  ...overrides,
});

const roster: RosterEntry[] = [
  {
    studentId: studentA,
    enrollmentId: "e-a",
    studentNumber: "MUGDA-26-0001",
    fullName: "Abdullah",
    rollNumber: "1",
  },
  {
    studentId: studentB,
    enrollmentId: "e-b",
    studentNumber: "MUGDA-26-0002",
    fullName: "Bilal",
    rollNumber: "2",
  },
];

type Fixture = Readonly<{
  section?: SectionContext | null;
  existing?: readonly ExistingRecord[];
  reasons?: HolidayReason[];
  updateScope?: BranchScope;
  leaves?: readonly ApprovedLeave[];
  sms?: SmsHooks;
}>;

const createService = (fixture: Fixture = {}) => {
  const saved: unknown[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: AttendanceRepository = {
    findSection: async () => (fixture.section === undefined ? section() : fixture.section),
    findRoster: async () => roster,
    findRecords: async () => fixture.existing ?? [],
    findApprovedLeaves: async () => fixture.leaves ?? [],
    saveSheet: async (_branch, _date, entries, recordedById, holidayOverride) => {
      saved.push({ entries, recordedById, holidayOverride });
    },
  };
  const access: AccessScope = {
    scopeFor: async () => fixture.updateScope ?? { kind: "assigned", branchIds: [mugdaId] },
    permissionsAt: async () => new Set(),
  };
  const service = createAttendanceService({
    repository,
    access,
    holidayReasons: async () => fixture.reasons ?? [],
    today: () => day("2026-11-17"),
    audit: { repository: { create: async (event) => void events.push(event) } },
    ...(fixture.sms ? { sms: fixture.sms } : {}),
  });
  return { service, saved, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const input = (
  overrides: Partial<Parameters<ReturnType<typeof createService>["service"]["saveSheet"]>[2]> = {},
) => ({
  sectionId,
  date: day("2026-11-16"),
  confirmHoliday: false,
  entries: [
    { studentId: studentA, status: "PRESENT" as const, remarks: null },
    { studentId: studentB, status: "ABSENT" as const, remarks: "Fever" },
  ],
  ...overrides,
});

describe("attendance sheet", () => {
  it("lists the section's students with any saved record and a summary", async () => {
    const { service } = createService({
      existing: [
        {
          studentId: studentA,
          status: "LATE",
          remarks: null,
          holidayOverride: false,
          recordedByName: "Clerk",
          createdAt: day("2026-11-16"),
        },
      ],
    });
    const sheet = await service.getSheet(mugdaId, sectionId, day("2026-11-16"));
    assert.equal(sheet.students.length, 2);
    assert.equal(sheet.students[0]?.record?.status, "LATE");
    assert.equal(sheet.students[1]?.record, null);
    assert.deepEqual(sheet.summary, {
      present: 0,
      absent: 0,
      late: 1,
      leave: 0,
      unmarked: 1,
      total: 2,
    });
  });

  it("marks students on approved leave", async () => {
    const { service } = createService({
      leaves: [{ requestId: "sl-1", studentId: studentB, reason: "Fever" }],
    });
    const sheet = await service.getSheet(mugdaId, sectionId, day("2026-11-16"));
    assert.equal(sheet.students[0]?.approvedLeave, null);
    assert.deepEqual(sheet.students[1]?.approvedLeave, { requestId: "sl-1", reason: "Fever" });
  });

  it("hides a section from another branch", async () => {
    const { service } = createService({ section: section({ branchId: otherBranch }) });
    await assert.rejects(
      () => service.getSheet(mugdaId, sectionId, day("2026-11-16")),
      hasCode("SECTION_NOT_FOUND"),
    );
  });

  it("shows the holiday reasons", async () => {
    const { service } = createService({ reasons: [{ type: "WEEKLY", weekday: "FRIDAY" }] });
    const sheet = await service.getSheet(mugdaId, sectionId, day("2026-11-20"));
    assert.equal(sheet.holiday.isHoliday, true);
  });
});

describe("saving attendance", () => {
  it("saves the sheet against each student's enrollment and audits the counts", async () => {
    const { service, saved, events } = createService();
    await service.saveSheet(actorId, mugdaId, input(), context);
    const call = saved[0] as {
      entries: { enrollmentId: string }[];
      holidayOverride: boolean;
      recordedById: string;
    };
    assert.deepEqual(
      call.entries.map((entry) => entry.enrollmentId),
      ["e-a", "e-b"],
    );
    assert.equal(call.holidayOverride, false);
    assert.equal(call.recordedById, actorId);
    assert.equal(events[0]?.action, "ATTENDANCE_RECORDED");
    assert.equal((events[0]?.afterData as { absent?: number } | undefined)?.absent, 1);
  });

  it("refuses a future date", async () => {
    const { service, saved } = createService();
    await assert.rejects(
      () => service.saveSheet(actorId, mugdaId, input({ date: day("2026-11-18") }), context),
      hasCode("ATTENDANCE_FUTURE_DATE"),
    );
    assert.deepEqual(saved, []);
  });

  it("refuses a date outside the academic year", async () => {
    const { service } = createService({
      section: section({
        academicYear: {
          name: "2026",
          status: "ACTIVE",
          startDate: day("2026-01-01"),
          endDate: day("2026-06-30"),
        },
      }),
    });
    await assert.rejects(
      () => service.saveSheet(actorId, mugdaId, input(), context),
      hasCode("ATTENDANCE_OUTSIDE_YEAR"),
    );
  });

  it("refuses students who are not in the section", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.saveSheet(
          actorId,
          mugdaId,
          input({
            entries: [
              {
                studentId: "11111111-2222-4333-8444-555555555555",
                status: "PRESENT",
                remarks: null,
              },
            ],
          }),
          context,
        ),
      hasCode("ATTENDANCE_STUDENT_NOT_IN_SECTION"),
    );
  });

  it("asks for confirmation on a holiday, then marks the override", async () => {
    const reasons: HolidayReason[] = [{ type: "HOLIDAY", holidayId: "h1", title: "Victory Day" }];
    const { service, saved } = createService({ reasons });
    await assert.rejects(
      () => service.saveSheet(actorId, mugdaId, input(), context),
      (error) =>
        hasCode("ATTENDANCE_ON_HOLIDAY")(error) &&
        JSON.stringify((error as { details?: unknown }).details).includes("Victory Day"),
    );
    assert.deepEqual(saved, []);
    await service.saveSheet(actorId, mugdaId, input({ confirmHoliday: true }), context);
    assert.equal((saved[0] as unknown as { holidayOverride: boolean }).holidayOverride, true);
  });

  it("tells SMS about today's absences and about students no longer absent", async () => {
    const calls: Parameters<SmsHooks["absences"]>[0][] = [];
    const sms: SmsHooks = { ...noSmsHooks, absences: (input) => void calls.push(input) };
    const existing: ExistingRecord[] = [
      {
        studentId: studentA,
        status: "ABSENT",
        remarks: null,
        holidayOverride: false,
        recordedByName: null,
        createdAt: day("2026-11-17"),
      },
    ];
    const { service } = createService({ existing, sms });
    // A past day sends nothing.
    await service.saveSheet(actorId, mugdaId, input(), context);
    assert.equal(calls.length, 0);
    await service.saveSheet(actorId, mugdaId, input({ date: day("2026-11-17") }), context);
    assert.deepEqual(calls, [
      {
        branchId: mugdaId,
        date: day("2026-11-17"),
        absentStudentIds: [studentB],
        clearedStudentIds: [studentA],
        actorId,
      },
    ]);
  });

  it("needs the update permission to change saved attendance", async () => {
    const existing: ExistingRecord[] = [
      {
        studentId: studentB,
        status: "PRESENT",
        remarks: null,
        holidayOverride: false,
        recordedByName: null,
        createdAt: day("2026-11-16"),
      },
    ];
    const denied = createService({ existing, updateScope: { kind: "assigned", branchIds: [] } });
    await assert.rejects(
      () => denied.service.saveSheet(actorId, mugdaId, input(), context),
      hasCode("ATTENDANCE_UPDATE_FORBIDDEN"),
    );
    assert.deepEqual(denied.saved, []);

    const allowed = createService({ existing });
    await allowed.service.saveSheet(actorId, mugdaId, input(), context);
    assert.equal(allowed.events[0]?.action, "ATTENDANCE_CORRECTED");
  });

  it("does not treat re-saving identical records as a correction", async () => {
    const existing: ExistingRecord[] = [
      {
        studentId: studentA,
        status: "PRESENT",
        remarks: null,
        holidayOverride: false,
        recordedByName: null,
        createdAt: day("2026-11-16"),
      },
    ];
    const { service, events } = createService({
      existing,
      updateScope: { kind: "assigned", branchIds: [] },
    });
    await service.saveSheet(actorId, mugdaId, input(), context);
    assert.equal(events[0]?.action, "ATTENDANCE_RECORDED");
  });

  it("refuses an inactive section", async () => {
    const { service } = createService({ section: section({ status: "INACTIVE" }) });
    await assert.rejects(
      () => service.saveSheet(actorId, mugdaId, input(), context),
      hasCode("ATTENDANCE_SECTION_INACTIVE"),
    );
  });
});

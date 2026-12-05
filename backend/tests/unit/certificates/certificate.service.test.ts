import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  CertificateRepository,
  CertificateRow,
  CertificateStudent,
  NewCertificate,
  TranscriptYearRow,
} from "../../../src/modules/certificates/certificate.interface";
import router from "../../../src/modules/certificates/certificate.routes";
import {
  createCertificateService,
  verificationCode,
} from "../../../src/modules/certificates/certificate.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const enrollment = (status: string, className: string, start: string, end: string | null) => ({
  status,
  academicYearName: start.slice(0, 4),
  className,
  sectionName: "A",
  rollNumber: "7",
  startDate: d(start),
  endDate: end ? d(end) : null,
});

const student = (overrides: Partial<CertificateStudent> = {}): CertificateStudent => ({
  id: "s1",
  branchId: "b1",
  studentNumber: "MUGDA-25-0001",
  admissionDate: d("2025-01-05"),
  fullName: "Abdullah",
  fullNameBn: null,
  gender: "MALE",
  dateOfBirth: d("2015-03-01"),
  status: "ACTIVE",
  fatherName: "Karim",
  motherName: "Amina",
  enrollments: [
    enrollment("ACTIVE", "Class 4", "2026-01-01", null),
    enrollment("PROMOTED", "Class 3", "2025-01-05", "2025-12-31"),
  ],
  ...overrides,
});

const year = (id: string, name: string, className: string, gpa: number): TranscriptYearRow => ({
  academicYearId: id,
  gradingScaleId: `scale-${id}`,
  academicYearName: name,
  className,
  sectionName: "A",
  rollNumber: "7",
  totalMarks: 480.5,
  gpa,
  grade: gpa >= 5 ? "A+" : "A",
  outcome: "PASSED",
  classRank: 3,
  classStudents: 45,
  subjects: [
    {
      name: "Bangla",
      code: "101",
      isFourth: false,
      weightedMarks: 85,
      grade: "A+",
      gradePoint: 5,
      failed: false,
    },
  ],
});

const setup = (
  people: readonly CertificateStudent[] = [student()],
  published: readonly TranscriptYearRow[] = [],
) => {
  const rows = new Map<string, CertificateRow>();
  const created: NewCertificate[] = [];
  const events: PersistedAuditEvent[] = [];
  let clashes = 0;
  const repository: CertificateRepository = {
    findBranch: async (id) =>
      id === "b1"
        ? { id, name: "Mugda", address: "Dhaka", phone: null, organizationName: "School Management System" }
        : null,
    findStudent: async (id) => people.find((entry) => entry.id === id) ?? null,
    findTranscriptYears: async () => published,
    findBands: async (scaleId) => [
      {
        grade: scaleId === "scale-y2" ? "A+" : "OLD",
        minPercent: 80,
        maxPercent: 100,
        gradePoint: 5,
      },
    ],
    createCertificate: async (data) => {
      if (data.verificationCode === "CLASHED1") {
        clashes += 1;
        const { Prisma } = await import("../../../generated/prisma/client");
        throw new Prisma.PrismaClientKnownRequestError("unique", {
          code: "P2002",
          clientVersion: "7",
        });
      }
      created.push(data);
      const id = `i${created.length}`;
      const prefix = { TESTIMONIAL: "TST", STUDENTSHIP: "STD", TRANSCRIPT: "TRN" }[data.kind];
      const documentNo = `${prefix}-2026-000${created.length}`;
      rows.set(id, {
        id,
        branchId: data.branchId,
        type: data.kind,
        documentNo,
        studentId: data.studentId,
        issueDate: d("2026-12-01"),
        issuerName: "Admin",
        printCount: 0,
        cancelledAt: null,
        cancellationReason: null,
        snapshot: { ...data.snapshot, documentNo },
      });
      return id;
    },
    listCertificates: async (branchId) =>
      [...rows.values()].filter((row) => row.branchId === branchId),
    findCertificate: async (id) => rows.get(id) ?? null,
    markPrinted: async (id) => {
      const row = rows.get(id) as CertificateRow;
      rows.set(id, { ...row, printCount: row.printCount + 1 });
      return row.printCount + 1;
    },
    cancelCertificate: async (id, reason) => {
      const row = rows.get(id) as CertificateRow;
      if (row.cancelledAt) return false;
      rows.set(id, { ...row, cancelledAt: new Date(), cancellationReason: reason });
      return true;
    },
  };
  const codes = ["CLASHED1", "ABCD2345", "WXYZ6789"];
  const service = createCertificateService({
    repository,
    today: () => "2026-12-01",
    code: () => codes.shift() ?? "QQQQ2222",
    duesOf: async () => 500,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, created, events, clashes: () => clashes };
};

const issueInput = {
  studentId: "s1",
  conduct: " ",
  purpose: "Passport",
  exam: null,
  academicYearIds: null,
} as const;

describe("certificate service", () => {
  it("issues a studentship certificate for the current class, retrying a code clash", async () => {
    const { service, created, events, clashes } = setup();
    const view = await service.issue("b1", { ...issueInput, kind: "STUDENTSHIP" }, context);
    assert.equal(clashes(), 1);
    assert.equal(view.documentNo, "STD-2026-0001");
    assert.equal(view.snapshot.verificationCode, "ABCD2345");
    assert.equal(view.snapshot.className, "Class 4");
    assert.equal(view.snapshot.studyFrom, "2025-01-05");
    assert.equal(view.snapshot.studyTo, null);
    assert.equal(view.snapshot.conduct, "Good");
    assert.equal(view.snapshot.purpose, "Passport");
    assert.equal(created[0]?.year, 2026);
    assert.deepEqual(
      events.map((event) => event.action),
      ["CERTIFICATE_ISSUED"],
    );
  });

  it("refuses a studentship certificate for a student who left, but gives a testimonial", async () => {
    const left = student({
      status: "LEFT",
      enrollments: [enrollment("WITHDRAWN", "Class 4", "2026-01-01", "2026-06-30")],
    });
    const { service } = setup([left]);
    await assert.rejects(
      service.issue("b1", { ...issueInput, kind: "STUDENTSHIP" }, context),
      hasCode("CERTIFICATE_NOT_ALLOWED"),
    );
    const exam = {
      name: "Dakhil",
      board: "Bangladesh Madrasah Education Board",
      year: "2026",
      roll: "123456",
      registrationNo: null,
      result: "GPA 5.00",
    };
    const view = await service.issue(
      "b1",
      { ...issueInput, kind: "TESTIMONIAL", conduct: "Very good", exam },
      context,
    );
    assert.equal(view.documentNo, "TST-2026-0001");
    assert.equal(view.snapshot.studyTo, "2026-06-30");
    assert.equal(view.snapshot.className, "Class 4");
    assert.deepEqual(view.snapshot.exam, exam);
  });

  it("checks a student: dues only warn, and says which kinds are blocked", async () => {
    const { service } = setup([student({ enrollments: [] })]);
    const check = await service.check("b1", "s1");
    assert.equal(check.dues, 500);
    assert.match(check.blocked.TESTIMONIAL ?? "", /never enrolled/);
    assert.match(check.blocked.STUDENTSHIP ?? "", /not an active student/);
    assert.match(check.blocked.TRANSCRIPT ?? "", /no published annual result/);
    assert.deepEqual(check.transcriptYears, []);
    await assert.rejects(service.check("b2", "s1"), hasCode("STUDENT_NOT_FOUND"));
  });

  it("issues a transcript of the chosen published years with the latest scale", async () => {
    const published = [year("y1", "2025", "Class 3", 4.5), year("y2", "2026", "Class 4", 5)];
    const { service, events } = setup([student()], published);
    const check = await service.check("b1", "s1");
    assert.equal(check.blocked.TRANSCRIPT, null);
    assert.deepEqual(
      check.transcriptYears.map((entry) => entry.academicYearName),
      ["2025", "2026"],
    );

    const all = await service.issue("b1", { ...issueInput, kind: "TRANSCRIPT" }, context);
    assert.equal(all.documentNo, "TRN-2026-0001");
    assert.deepEqual(
      all.snapshot.transcript?.years.map((entry) => [entry.academicYearName, entry.gpa]),
      [
        ["2025", 4.5],
        ["2026", 5],
      ],
    );
    assert.equal(all.snapshot.transcript?.bands[0]?.grade, "A+");
    assert.equal("academicYearId" in (all.snapshot.transcript?.years[0] ?? {}), false);
    assert.equal(all.snapshot.exam, null);

    const one = await service.issue(
      "b1",
      { ...issueInput, kind: "TRANSCRIPT", academicYearIds: ["y1"] },
      context,
    );
    assert.deepEqual(
      one.snapshot.transcript?.years.map((entry) => entry.className),
      ["Class 3"],
    );
    assert.equal(one.snapshot.transcript?.bands[0]?.grade, "OLD");
    await assert.rejects(
      service.issue("b1", { ...issueInput, kind: "TRANSCRIPT", academicYearIds: ["y9"] }, context),
      hasCode("CERTIFICATE_NOT_ALLOWED"),
    );
    assert.equal(events.filter((event) => event.action === "CERTIFICATE_ISSUED").length, 2);

    const studentship = await service.issue("b1", { ...issueInput, kind: "STUDENTSHIP" }, context);
    assert.equal(studentship.snapshot.transcript, null);
  });

  it("refuses a transcript without a published annual result", async () => {
    const { service } = setup();
    await assert.rejects(
      service.issue("b1", { ...issueInput, kind: "TRANSCRIPT" }, context),
      hasCode("CERTIFICATE_NOT_ALLOWED"),
    );
  });

  it("prints, marks later prints as duplicates, and cancels once", async () => {
    const { service, events } = setup();
    const view = await service.issue("b1", { ...issueInput, kind: "STUDENTSHIP" }, context);
    assert.equal((await service.print("b1", view.id, context)).duplicate, false);
    assert.equal((await service.print("b1", view.id, context)).duplicate, true);
    await assert.rejects(service.print("b2", view.id, context), hasCode("CERTIFICATE_NOT_FOUND"));
    const cancelled = await service.cancel("b1", view.id, " Wrong name ", context);
    assert.equal(cancelled.cancelled?.reason, "Wrong name");
    await assert.rejects(
      service.cancel("b1", view.id, "again", context),
      hasCode("CERTIFICATE_CANCELLED"),
    );
    await assert.rejects(service.print("b1", view.id, context), hasCode("CERTIFICATE_CANCELLED"));
    assert.deepEqual(
      events.map((event) => event.action),
      ["CERTIFICATE_ISSUED", "CERTIFICATE_REPRINTED", "CERTIFICATE_CANCELLED"],
    );
  });

  it("makes 8-letter codes without confusable letters", () => {
    for (let index = 0; index < 50; index += 1)
      assert.match(verificationCode(), /^[A-HJ-NP-Z2-9]{8}$/);
  });

  it("registers its routes", () => {
    const paths = router.stack.map((layer) => layer.route?.path);
    assert.equal(paths.length, 5);
    assert.ok(paths.includes("/branches/:branchId/certificates/:issueId/cancel"));
  });
});

import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  AdmissionRecord,
  AdmissionRepository,
  AdmissionStatus,
  EnrollmentPlan,
  SectionRef,
} from "../../../src/modules/admissions/admission.interface";
import {
  buildGuardianPlan,
  createAdmissionService,
} from "../../../src/modules/admissions/admission.service";
import {
  createAdmissionSchema,
  enrollSchema,
} from "../../../src/modules/admissions/admission.validation";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";
import { getFieldCipher } from "../../../src/utility/fieldEncryption";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const admissionId = "5ab18fa6-bfaa-4c5e-8cc6-de526b708f66";
const classId = "3e9f6d84-9d88-4a3c-8aa4-bc304f5e6d44";
const academicYearId = "4fa07e95-ae99-4b4d-9bb5-cd415a6f7e55";
const sectionId = "0b6c3a51-6a55-4d0f-9d71-8f0d1c2b3a11";
const studentId = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const utc = (value: string) => new Date(`${value}T00:00:00.000Z`);

const record = (overrides: Partial<AdmissionRecord> = {}): AdmissionRecord => ({
  id: admissionId,
  branchId: mugdaId,
  applicationNo: "APP-26-0001",
  source: "OFFLINE",
  applicantName: "Abdullah Rahman",
  applicantNameBn: null,
  birthCertificateNo: null,
  dateOfBirth: "2019-03-10",
  gender: "MALE",
  phone: null,
  email: null,
  fatherName: "Karim Rahman",
  fatherPhone: "01711000000",
  motherName: "Ayesha Begum",
  motherPhone: null,
  guardianName: "Karim Rahman",
  guardianPhone: "01711000000",
  guardianRelation: "FATHER",
  presentAddress: null,
  previousSchool: null,
  residentialStatus: "NON_RESIDENT",
  isHifz: false,
  documentChecklist: [],
  academicYearId,
  appliedClassId: classId,
  appliedGroupStreamId: null,
  mediumId: null,
  status: "APPROVED",
  submittedAt: null,
  reviewedAt: null,
  reviewRemarks: null,
  studentId: null,
  photoFileId: null,
  createdAt: utc("2026-01-05"),
  academicYear: { id: academicYearId, name: "2026" },
  appliedClass: { id: classId, name: "One" },
  groupStream: null,
  medium: null,
  student: null,
  ...overrides,
});

type Fixture = Readonly<{
  existing?: AdmissionRecord | null;
  yearStatus?: string;
  classBranchId?: string;
  section?: SectionRef | null;
  activeInSection?: number;
  rollTaken?: boolean;
  enrollClaimed?: boolean;
  enrolledStudent?: Readonly<{ studentNumber: string }> | null;
  openApplication?: Readonly<{ applicationNo: string }> | null;
}>;

const createService = (fixture: Fixture = {}) => {
  const discarded: string[] = [];
  const removedFiles: string[] = [];
  const plans: EnrollmentPlan[] = [];
  const transitions: { from: readonly AdmissionStatus[]; to: AdmissionStatus }[] = [];
  const events: PersistedAuditEvent[] = [];
  let current = fixture.existing === undefined ? record() : fixture.existing;
  const repository: AdmissionRepository = {
    findMany: async () => ({ items: current ? [current] : [], total: current ? 1 : 0 }),
    findById: async (id) => (current?.id === id ? current : null),
    findStudentByBirthCertificateHash: async () => fixture.enrolledStudent ?? null,
    findOpenAdmissionByBirthCertificateHash: async () => fixture.openApplication ?? null,
    findAcademicYear: async () => ({
      branchId: mugdaId,
      status: fixture.yearStatus ?? "ACTIVE",
      startDate: utc("2026-01-01"),
      endDate: utc("2026-12-31"),
    }),
    findClass: async () => ({ branchId: fixture.classBranchId ?? mugdaId, status: "ACTIVE" }),
    findGroupStream: async () => ({ status: "ACTIVE" }),
    findMedium: async () => ({ status: "ACTIVE" }),
    findSection: async () =>
      fixture.section === undefined
        ? { branchId: mugdaId, classId, academicYearId, status: "ACTIVE", capacity: 30 }
        : fixture.section,
    countActiveEnrollments: async () => fixture.activeInSection ?? 0,
    isRollTaken: async () => fixture.rollTaken ?? false,
    findBranchCode: async () => "MUGDA",
    create: async (branchId, sequenceYear, data) => {
      current = record({
        ...(data as unknown as Partial<AdmissionRecord>),
        branchId,
        applicationNo: `APP-${sequenceYear % 100}-0001`,
        status: "SUBMITTED",
        dateOfBirth: "2019-03-10",
      });
      return current;
    },
    update: async (_id, data) => {
      current = { ...(current ?? record()), ...(data as unknown as Partial<AdmissionRecord>) };
      return current;
    },
    transition: async (_id, from, to) => {
      transitions.push({ from, to });
      if (!current || !from.includes(current.status)) return null;
      current = { ...current, status: to };
      return current;
    },
    discardPhoto: async (_id, fileId) => {
      discarded.push(fileId);
      if (current) current = { ...current, photoFileId: null };
      return `admissions/${mugdaId}/photos/${fileId}.webp`;
    },
    enroll: async (plan) => {
      plans.push(plan);
      if (fixture.enrollClaimed === false) return null;
      current = { ...(current ?? record()), status: "ENROLLED", studentId };
      return {
        admission: current,
        student: { id: studentId, studentNumber: "MUGDA-26-0001", fullName: plan.student.fullName },
        reusedGuardianCount: 0,
      };
    },
  };
  const service = createAdmissionService({
    repository,
    today: () => utc("2026-03-15"),
    audit: { repository: { create: async (event) => void events.push(event) } },
    storage: {
      write: async () => undefined,
      remove: async (relativePath) => void removedFiles.push(relativePath),
      open: async () => {
        throw new Error("not used");
      },
    },
  });
  return { service, plans, transitions, events, discarded, removedFiles, stored: () => current };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const createInput = {
  branchId: mugdaId,
  applicantName: "Abdullah Rahman",
  dateOfBirth: utc("2019-03-10"),
  gender: "MALE" as const,
  guardianName: "Karim Rahman",
  guardianPhone: "01711000000",
  academicYearId,
  appliedClassId: classId,
};

describe("admission service", () => {
  it("creates a submitted application numbered by the academic year", async () => {
    const { service, events } = createService({ existing: null });
    const item = await service.createAdmission(createInput, context);

    assert.equal(item.status, "SUBMITTED");
    assert.equal(item.applicationNo, "APP-26-0001");
    assert.equal(events[0]?.action, "ADMISSION_CREATED");
  });

  it("rejects a class from another branch", async () => {
    const { service } = createService({ existing: null, classBranchId: narayanganjId });
    await assert.rejects(
      () => service.createAdmission(createInput, context),
      (error) =>
        hasCode("ADMISSION_REFERENCE_INVALID")(error) &&
        JSON.stringify((error as { details?: unknown }).details).includes("appliedClassId"),
    );
  });

  it("only edits applications that are still submitted", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.updateAdmission(admissionId, mugdaId, { applicantName: "New" }, context),
      hasCode("ADMISSION_STATUS_INVALID"),
    );
  });

  it("approves a submitted application and audits it", async () => {
    const { service, events } = createService({ existing: record({ status: "SUBMITTED" }) });
    const item = await service.approveAdmission(admissionId, mugdaId, "Interview passed", context);

    assert.equal(item.status, "APPROVED");
    assert.equal(events[0]?.action, "ADMISSION_APPROVED");
  });

  it("does not approve an application twice", async () => {
    const { service, transitions } = createService();
    await assert.rejects(
      () => service.approveAdmission(admissionId, mugdaId, null, context),
      hasCode("ADMISSION_STATUS_INVALID"),
    );
    assert.deepEqual(transitions, []);
  });

  it("hides applications from another branch", async () => {
    const { service } = createService({ existing: record({ branchId: narayanganjId }) });
    await assert.rejects(
      () => service.getForBranch(admissionId, mugdaId),
      hasCode("ADMISSION_NOT_FOUND"),
    );
  });

  it("enrolls an approved applicant mid-year with the approved defaults", async () => {
    const { service, plans, events } = createService();
    const outcome = await service.enrollAdmission(
      admissionId,
      mugdaId,
      { sectionId, rollNumber: "5" },
      context,
    );

    const plan = plans[0];
    assert.equal(outcome.student.studentNumber, "MUGDA-26-0001");
    assert.deepEqual(outcome.warnings, []);
    assert.equal(plan?.branchCode, "MUGDA");
    assert.equal(plan?.sequenceYear, 2026);
    assert.equal(plan?.startDate.toISOString().slice(0, 10), "2026-03-15");
    assert.equal(plan?.student.residentialStatus, "NON_RESIDENT");
    assert.deepEqual(
      events.map((event) => event.action),
      ["ADMISSION_ENROLLED", "STUDENT_ADMITTED"],
    );
  });

  it("starts an early admission on the first day of the academic year", async () => {
    const { service, plans } = createService();
    await service.enrollAdmission(
      admissionId,
      mugdaId,
      { admissionDate: utc("2025-11-20") },
      context,
    );

    assert.equal(plans[0]?.startDate.toISOString().slice(0, 10), "2026-01-01");
    assert.equal(plans[0]?.admissionDate.toISOString().slice(0, 10), "2025-11-20");
  });

  it("rejects an admission date after the academic year", async () => {
    const { service } = createService();
    await assert.rejects(
      () =>
        service.enrollAdmission(
          admissionId,
          mugdaId,
          { admissionDate: utc("2027-01-10") },
          context,
        ),
      hasCode("ADMISSION_DATE_OUTSIDE_YEAR"),
    );
  });

  it("warns, but still enrolls, when the section is full", async () => {
    const { service, plans } = createService({ activeInSection: 30 });
    const outcome = await service.enrollAdmission(admissionId, mugdaId, { sectionId }, context);

    assert.deepEqual(outcome.warnings, ["SECTION_CAPACITY_EXCEEDED"]);
    assert.equal(plans.length, 1);
  });

  it("rejects a roll number already used in the section", async () => {
    const { service, plans } = createService({ rollTaken: true });
    await assert.rejects(
      () => service.enrollAdmission(admissionId, mugdaId, { sectionId, rollNumber: "5" }, context),
      hasCode("ENROLLMENT_ROLL_TAKEN"),
    );
    assert.deepEqual(plans, []);
  });

  it("rejects a section of another class", async () => {
    const { service } = createService({
      section: {
        branchId: mugdaId,
        classId: "11111111-2222-4333-8444-555555555555",
        academicYearId,
        status: "ACTIVE",
        capacity: null,
      },
    });
    await assert.rejects(
      () => service.enrollAdmission(admissionId, mugdaId, { sectionId }, context),
      hasCode("ADMISSION_REFERENCE_INVALID"),
    );
  });

  it("refuses to enroll an application that is not approved", async () => {
    const { service } = createService({ existing: record({ status: "SUBMITTED" }) });
    await assert.rejects(
      () => service.enrollAdmission(admissionId, mugdaId, {}, context),
      hasCode("ADMISSION_STATUS_INVALID"),
    );
  });

  it("reports a conflict when another request enrolled the application first", async () => {
    const { service } = createService({ enrollClaimed: false });
    await assert.rejects(
      () => service.enrollAdmission(admissionId, mugdaId, {}, context),
      hasCode("ADMISSION_STATUS_INVALID"),
    );
  });
});

describe("admission birth registration number", () => {
  const number = "20191234567890123";
  const cipher = getFieldCipher();

  it("stores the number encrypted with a lookup hash and returns it decrypted", async () => {
    const { service, stored } = createService({ existing: null });
    const item = await service.createAdmission(
      { ...createInput, birthCertificateNo: number },
      context,
    );

    const raw = stored() as AdmissionRecord & { birthCertificateHash?: string };
    assert.equal(item.birthCertificateNo, number);
    assert.notEqual(raw.birthCertificateNo, number);
    assert.equal(cipher.decrypt(raw.birthCertificateNo ?? ""), number);
    assert.equal(raw.birthCertificateHash, cipher.lookupHash("birth-registration", number));
  });

  it("masks the number in lists", async () => {
    const { service } = createService({
      existing: record({ birthCertificateNo: cipher.encrypt(number) }),
    });
    const list = await service.listAdmissions(mugdaId, { page: 1, pageSize: 20 });
    assert.equal(list.items[0]?.birthCertificateNo, `${"•".repeat(13)}0123`);
  });

  it("does not write the number to the audit log", async () => {
    const { service, events } = createService({ existing: null });
    await service.createAdmission({ ...createInput, birthCertificateNo: number }, context);
    assert.equal(JSON.stringify(events).includes(number), false);
  });

  it("rejects a number that already belongs to an enrolled student", async () => {
    const { service } = createService({
      existing: null,
      enrolledStudent: { studentNumber: "MUGDA-26-0007" },
    });
    await assert.rejects(
      () => service.createAdmission({ ...createInput, birthCertificateNo: number }, context),
      hasCode("ADMISSION_BIRTH_CERTIFICATE_ENROLLED"),
    );
  });

  it("rejects a number used by another open application", async () => {
    const { service } = createService({
      existing: record({ status: "SUBMITTED" }),
      openApplication: { applicationNo: "APP-26-0004" },
    });
    await assert.rejects(
      () => service.updateAdmission(admissionId, mugdaId, { birthCertificateNo: number }, context),
      hasCode("ADMISSION_BIRTH_CERTIFICATE_PENDING"),
    );
  });

  it("copies the encrypted number and its hash to the new student", async () => {
    const encrypted = cipher.encrypt(number);
    const { service, plans } = createService({
      existing: record({ birthCertificateNo: encrypted }),
    });
    await service.enrollAdmission(admissionId, mugdaId, {}, context);

    assert.equal(plans[0]?.student.birthCertificateNo, encrypted);
    assert.equal(
      plans[0]?.student.birthCertificateHash,
      cipher.lookupHash("birth-registration", number),
    );
  });

  it("refuses to enroll a child who is already a student", async () => {
    const { service, plans } = createService({
      existing: record({ birthCertificateNo: cipher.encrypt(number) }),
      enrolledStudent: { studentNumber: "MUGDA-26-0007" },
    });
    await assert.rejects(
      () => service.enrollAdmission(admissionId, mugdaId, {}, context),
      hasCode("ADMISSION_BIRTH_CERTIFICATE_ENROLLED"),
    );
    assert.deepEqual(plans, []);
  });
});

describe("admission applicant photo lifecycle", () => {
  const photoId = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";

  it.each([
    ["rejected", "rejectAdmission", "REJECTED"],
    ["cancelled", "cancelAdmission", "CANCELLED"],
  ] as const)("deletes the photo when the application is %s", async (_label, method, status) => {
    const { service, discarded, removedFiles, events } = createService({
      existing: record({ status: "SUBMITTED", photoFileId: photoId }),
    });
    const item = await service[method](admissionId, mugdaId, "No seat", context);

    assert.equal(item.status, status);
    assert.equal(item.photoFileId, null);
    assert.deepEqual(discarded, [photoId]);
    assert.deepEqual(removedFiles, [`admissions/${mugdaId}/photos/${photoId}.webp`]);
    assert.equal(
      (events[0]?.afterData as { photoDeleted?: boolean } | undefined)?.photoDeleted,
      true,
    );
  });

  it("keeps the photo when the application is approved", async () => {
    const { service, discarded, removedFiles } = createService({
      existing: record({ status: "SUBMITTED", photoFileId: photoId }),
    });
    const item = await service.approveAdmission(admissionId, mugdaId, null, context);

    assert.equal(item.photoFileId, photoId);
    assert.deepEqual(discarded, []);
    assert.deepEqual(removedFiles, []);
  });

  it("hands the photo to the new student on enrollment", async () => {
    const { service, plans, removedFiles } = createService({
      existing: record({ photoFileId: photoId }),
    });
    await service.enrollAdmission(admissionId, mugdaId, {}, context);

    assert.equal(plans[0]?.photoFileId, photoId);
    assert.deepEqual(removedFiles, []);
  });

  it("does nothing extra for an application without a photo", async () => {
    const { service, discarded } = createService({ existing: record({ status: "SUBMITTED" }) });
    await service.rejectAdmission(admissionId, mugdaId, "No seat", context);
    assert.deepEqual(discarded, []);
  });
});

describe("buildGuardianPlan", () => {
  it("merges a father guardian into the father entry and keeps the mother", () => {
    assert.deepEqual(buildGuardianPlan(record()), [
      { relation: "FATHER", name: "Karim Rahman", phone: "01711000000", isPrimary: true },
      { relation: "MOTHER", name: "Ayesha Begum", phone: null, isPrimary: false },
    ]);
  });

  it("adds a separate primary guardian for other relations", () => {
    const plan = buildGuardianPlan(
      record({
        guardianRelation: "UNCLE",
        guardianName: "Jamal Uddin",
        guardianPhone: "01822000000",
        motherName: null,
      }),
    );
    assert.deepEqual(plan, [
      { relation: "FATHER", name: "Karim Rahman", phone: "01711000000", isPrimary: false },
      { relation: "UNCLE", name: "Jamal Uddin", phone: "01822000000", isPrimary: true },
    ]);
  });

  it("creates the mother entry from the guardian when only the guardian is given", () => {
    const plan = buildGuardianPlan(
      record({
        fatherName: null,
        fatherPhone: null,
        motherName: null,
        guardianRelation: "MOTHER",
        guardianName: "Ayesha Begum",
        guardianPhone: "01933000000",
      }),
    );
    assert.deepEqual(plan, [
      { relation: "MOTHER", name: "Ayesha Begum", phone: "01933000000", isPrimary: true },
    ]);
  });
});

describe("admission validation", () => {
  it("requires the approved mandatory fields", () => {
    const body = {
      applicantName: "Abdullah",
      dateOfBirth: "2019-03-10",
      gender: "MALE",
      guardianName: "Karim",
      guardianPhone: "01711000000",
      academicYearId,
      appliedClassId: classId,
    };
    assert.equal(createAdmissionSchema.body.safeParse(body).success, true);
    for (const key of Object.keys(body)) {
      const { [key as keyof typeof body]: _removed, ...rest } = body;
      assert.equal(createAdmissionSchema.body.safeParse(rest).success, false, key);
    }
  });

  it("requires a section before a roll number", () => {
    assert.equal(enrollSchema.body.safeParse({ rollNumber: "4" }).success, false);
    assert.equal(enrollSchema.body.safeParse({ sectionId, rollNumber: "4" }).success, true);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type {
  ActiveEnrollmentRef,
  SectionRef,
  StudentDetail,
  StudentRepository,
} from "../../../src/modules/students/student.interface";
import { createStudentService } from "../../../src/modules/students/student.service";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";
import { getFieldCipher } from "../../../src/utility/fieldEncryption";

const mugdaId = "a8a0d6e6-1b01-4865-a737-7a1a74ca5192";
const narayanganjId = "33776e6d-4d5d-4347-a94e-7f261b451ece";
const studentId = "6bc29ab7-c0bb-4d6f-9dd7-ef637c819077";
const guardianId = "2d8e5c73-8c77-4f2b-9f93-ab2f3e4d5c33";
const otherGuardianId = "1c7d4b62-7b66-4e1a-8e82-9a1e2d3c4b22";
const classId = "3e9f6d84-9d88-4a3c-8aa4-bc304f5e6d44";
const academicYearId = "4fa07e95-ae99-4b4d-9bb5-cd415a6f7e55";
const sectionA = "0b6c3a51-6a55-4d0f-9d71-8f0d1c2b3a11";
const sectionB = "7cd3a1b2-1111-4c2d-8e3f-0a1b2c3d4e5f";
const enrollmentId = "5ab18fa6-bfaa-4c5e-8cc6-de526b708f66";

const context = {
  actorId: "d04c1f9c-2e6e-4828-b2f2-c3dcb0f2804a",
  requestId: "request-1",
  ipAddress: "127.0.0.1",
  userAgent: "Vitest",
};

const detail = (overrides: Partial<StudentDetail> = {}): StudentDetail => ({
  id: studentId,
  branchId: mugdaId,
  studentNumber: "MUGDA-26-0001",
  admissionNo: "MUGDA-26-0001",
  legacyStudentNo: null,
  fullName: "Abdullah Rahman",
  fullNameBn: null,
  birthCertificateNo: null,
  dateOfBirth: "2019-03-10",
  gender: "MALE",
  phone: null,
  residentialStatus: null,
  isHifz: false,
  status: "ACTIVE",
  admissionDate: "2026-01-05",
  photoFileId: null,
  currentEnrollment: null,
  primaryGuardian: null,
  email: null,
  bloodGroup: null,
  religion: null,
  nationality: null,
  presentAddress: null,
  permanentAddress: null,
  previousSchool: null,
  guardians: [
    {
      guardianId,
      relation: "FATHER",
      isPrimary: true,
      isEmergency: true,
      name: "Karim Rahman",
      phone: "01711000000",
      email: null,
      occupation: null,
      address: null,
    },
  ],
  enrollments: [],
  ...overrides,
});

type Fixture = Readonly<{
  student?: StudentDetail | null;
  enrollment?: ActiveEnrollmentRef | null;
  section?: SectionRef | null;
  activeInSection?: number;
  rollTaken?: boolean;
  existingGuardian?: string | null;
  uniqueOnUpdate?: boolean;
  birthCertificateOwner?: Readonly<{ id: string; studentNumber: string }> | null;
}>;

const createService = (fixture: Fixture = {}) => {
  const enrollmentWrites: unknown[] = [];
  const profileWrites: Record<string, unknown>[] = [];
  const guardianAdds: unknown[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: StudentRepository = {
    findMany: async () => ({ items: [], total: 0 }),
    findById: async (id) => {
      const student = fixture.student === undefined ? detail() : fixture.student;
      return student?.id === id ? student : null;
    },
    updateProfile: async (_id, data) => {
      if (fixture.uniqueOnUpdate) {
        const { Prisma } = await import("../../../generated/prisma/client");
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "test",
        });
      }
      profileWrites.push(data);
    },
    findGuardianByPhoneAndName: async () => fixture.existingGuardian ?? null,
    findStudentByBirthCertificateHash: async () => fixture.birthCertificateOwner ?? null,
    addGuardian: async (...args) => {
      guardianAdds.push(args);
    },
    updateGuardian: async () => undefined,
    findActiveEnrollment: async () =>
      fixture.enrollment === undefined
        ? { id: enrollmentId, academicYearId, classId, sectionId: sectionA, rollNumber: "3" }
        : fixture.enrollment,
    findSection: async () =>
      fixture.section === undefined
        ? { branchId: mugdaId, classId, academicYearId, status: "ACTIVE", capacity: 40 }
        : fixture.section,
    countActiveEnrollments: async () => fixture.activeInSection ?? 0,
    isRollTaken: async () => fixture.rollTaken ?? false,
    updateEnrollment: async (_id, data) => {
      enrollmentWrites.push(data);
    },
  };
  const service = createStudentService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, enrollmentWrites, profileWrites, guardianAdds, events };
};

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

describe("student birth registration number", () => {
  const number = "20191234567890123";
  const cipher = getFieldCipher();

  it("encrypts the number with its hash and audits only the field name", async () => {
    const { service, profileWrites, events } = createService();
    await service.updateStudent(studentId, mugdaId, { birthCertificateNo: number }, context);

    const written = profileWrites[0] ?? {};
    assert.equal(cipher.decrypt(String(written.birthCertificateNo)), number);
    assert.equal(written.birthCertificateHash, cipher.lookupHash("birth-registration", number));
    assert.equal(JSON.stringify(events).includes(number), false);
  });

  it("clears the number and its hash", async () => {
    const { service, profileWrites } = createService();
    await service.updateStudent(studentId, mugdaId, { birthCertificateNo: null }, context);
    assert.deepEqual(profileWrites[0], { birthCertificateNo: null, birthCertificateHash: null });
  });

  it("rejects a number that belongs to another student in the branch", async () => {
    const { service, profileWrites } = createService({
      birthCertificateOwner: { id: "other-student", studentNumber: "MUGDA-26-0003" },
    });
    await assert.rejects(
      () => service.updateStudent(studentId, mugdaId, { birthCertificateNo: number }, context),
      hasCode("STUDENT_BIRTH_CERTIFICATE_EXISTS"),
    );
    assert.deepEqual(profileWrites, []);
  });

  it("allows saving the student's own number again", async () => {
    const { service, profileWrites } = createService({
      birthCertificateOwner: { id: studentId, studentNumber: "MUGDA-26-0001" },
    });
    await service.updateStudent(studentId, mugdaId, { birthCertificateNo: number }, context);
    assert.equal(profileWrites.length, 1);
  });

  it("shows the number decrypted on the profile", async () => {
    const { service } = createService({
      student: detail({ birthCertificateNo: cipher.encrypt(number) }),
    });
    const student = await service.getForBranch(studentId, mugdaId);
    assert.equal(student.birthCertificateNo, number);
  });
});

describe("student service", () => {
  it("hides students from another branch", async () => {
    const { service } = createService({ student: detail({ branchId: narayanganjId }) });
    await assert.rejects(
      () => service.getForBranch(studentId, mugdaId),
      hasCode("STUDENT_NOT_FOUND"),
    );
  });

  it("keeps first name in sync with the single name field and audits only field names", async () => {
    const { service, profileWrites, events } = createService();
    await service.updateStudent(studentId, mugdaId, { fullName: "Abdullah Al Rahman" }, context);

    assert.deepEqual(profileWrites[0], {
      fullName: "Abdullah Al Rahman",
      firstName: "Abdullah Al Rahman",
      lastName: null,
    });
    assert.deepEqual(
      (events[0]?.afterData as { changedFields?: string[] } | undefined)?.changedFields,
      ["fullName"],
    );
  });

  it("reports a duplicate previous-system ID", async () => {
    const { service } = createService({ uniqueOnUpdate: true });
    await assert.rejects(
      () => service.updateStudent(studentId, mugdaId, { legacyStudentNo: "10015" }, context),
      hasCode("STUDENT_LEGACY_NO_EXISTS"),
    );
  });

  it("moves to another section and clears the old roll", async () => {
    const { service, enrollmentWrites } = createService();
    const result = await service.updateEnrollment(
      studentId,
      mugdaId,
      { sectionId: sectionB },
      context,
    );

    assert.deepEqual(enrollmentWrites, [{ sectionId: sectionB, rollNumber: null }]);
    assert.deepEqual(result.warnings, []);
  });

  it("warns when the new section is full", async () => {
    const { service } = createService({ activeInSection: 40 });
    const result = await service.updateEnrollment(
      studentId,
      mugdaId,
      { sectionId: sectionB, rollNumber: "9" },
      context,
    );
    assert.deepEqual(result.warnings, ["SECTION_CAPACITY_EXCEEDED"]);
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
      () => service.updateEnrollment(studentId, mugdaId, { sectionId: sectionB }, context),
      hasCode("ENROLLMENT_SECTION_INVALID"),
    );
  });

  it("rejects a roll number used by another student", async () => {
    const { service, enrollmentWrites } = createService({ rollTaken: true });
    await assert.rejects(
      () => service.updateEnrollment(studentId, mugdaId, { rollNumber: "7" }, context),
      hasCode("ENROLLMENT_ROLL_TAKEN"),
    );
    assert.deepEqual(enrollmentWrites, []);
  });

  it("requires a section for a roll number", async () => {
    const { service } = createService({
      enrollment: { id: enrollmentId, academicYearId, classId, sectionId: null, rollNumber: null },
    });
    await assert.rejects(
      () => service.updateEnrollment(studentId, mugdaId, { rollNumber: "7" }, context),
      hasCode("ENROLLMENT_ROLL_REQUIRES_SECTION"),
    );
  });

  it("requires an active enrollment", async () => {
    const { service } = createService({ enrollment: null });
    await assert.rejects(
      () => service.updateEnrollment(studentId, mugdaId, { sectionId: sectionB }, context),
      hasCode("STUDENT_NO_ACTIVE_ENROLLMENT"),
    );
  });

  it("reuses a sibling's guardian with the same phone and name", async () => {
    const { service, guardianAdds, events } = createService({
      existingGuardian: otherGuardianId,
    });
    await service.addGuardian(
      studentId,
      mugdaId,
      { name: "Ayesha Begum", phone: "01933000000", relation: "MOTHER" },
      context,
    );

    assert.equal((guardianAdds[0] as unknown[])[2], otherGuardianId);
    assert.equal(
      (events[0]?.afterData as { reusedExistingGuardian?: boolean } | undefined)
        ?.reusedExistingGuardian,
      true,
    );
  });

  it("does not link the same guardian twice", async () => {
    const { service } = createService({ existingGuardian: guardianId });
    await assert.rejects(
      () =>
        service.addGuardian(
          studentId,
          mugdaId,
          { name: "Karim Rahman", phone: "01711000000", relation: "FATHER" },
          context,
        ),
      hasCode("STUDENT_GUARDIAN_EXISTS"),
    );
  });

  it("keeps at least one primary guardian", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.updateGuardian(studentId, mugdaId, guardianId, { isPrimary: false }, context),
      hasCode("STUDENT_PRIMARY_GUARDIAN_REQUIRED"),
    );
  });

  it("does not edit a guardian of another student", async () => {
    const { service } = createService();
    await assert.rejects(
      () => service.updateGuardian(studentId, mugdaId, otherGuardianId, { name: "X" }, context),
      hasCode("STUDENT_GUARDIAN_NOT_FOUND"),
    );
  });
});

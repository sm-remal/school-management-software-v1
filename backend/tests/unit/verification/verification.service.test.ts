import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { optionalBloodGroup } from "../../../src/utility/fieldSchemas";
import type {
  CardHit,
  DocumentHit,
  VerificationRepository,
} from "../../../src/modules/verification/verification.interface";
import router from "../../../src/modules/verification/verification.routes";
import { createVerificationService } from "../../../src/modules/verification/verification.service";
import { verifySchema } from "../../../src/modules/verification/verification.validation";

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const printed = {
  organizationName: "School Management System",
  branchName: "Mugda",
  fullName: "Abdullah",
  studentNumber: "MUGDA-26-0001",
  className: "Class 4",
  sectionName: "A",
  academicYearName: "2026",
  dateOfBirth: "2015-03-01",
  fatherName: "Karim",
};

const certificate: DocumentHit = {
  type: "STUDENTSHIP",
  documentNo: "STD-2026-0001",
  issueDate: d("2026-12-01"),
  cancelledAt: null,
  studentNumber: "MUGDA-26-0001",
  snapshot: printed,
};

const tcs: readonly DocumentHit[] = [
  {
    type: "TRANSFER_CERTIFICATE",
    documentNo: "TC-2026-0001",
    issueDate: d("2026-11-30"),
    cancelledAt: d("2026-12-01"),
    studentNumber: "MUGDA-26-0001",
    snapshot: { ...printed, leavingDate: "2026-11-30" },
  },
  {
    // The same number in another branch.
    type: "TRANSFER_CERTIFICATE",
    documentNo: "TC-2026-0001",
    issueDate: d("2026-11-30"),
    cancelledAt: null,
    studentNumber: "NGANJ-26-0009",
    snapshot: {
      ...printed,
      branchName: "Narayanganj",
      fullName: "Other",
      studentNumber: "NGANJ-26-0009",
    },
  },
];

const cards: readonly CardHit[] = [
  {
    holderType: "STUDENT",
    cardNo: "IDC-2025-0001",
    issuedAt: d("2025-01-10"),
    validUntil: d("2025-12-31"),
    replacedAt: null,
    holderNumber: "MUGDA-25-0001",
    snapshot: printed,
  },
  {
    holderType: "EMPLOYEE",
    cardNo: "IDC-2026-0002",
    issuedAt: d("2026-12-01"),
    validUntil: null,
    replacedAt: d("2026-12-02"),
    holderNumber: "T-1001",
    snapshot: {
      ...printed,
      fullName: "Abdul Hai",
      designationName: "Teacher",
      departmentName: null,
    },
  },
];

const transcript: DocumentHit = {
  type: "TRANSCRIPT",
  documentNo: "TRN-2026-0001",
  issueDate: d("2026-12-01"),
  cancelledAt: null,
  studentNumber: "MUGDA-26-0001",
  snapshot: {
    ...printed,
    transcript: {
      years: [
        { academicYearName: "2025", className: "Class 3" },
        { academicYearName: "2026", className: "Class 4" },
      ],
      bands: [],
    },
  },
};

const repository: VerificationRepository = {
  findByCode: async (code) =>
    code === "APZ2GYAZ" ? certificate : code === "TRNC2345" ? transcript : null,
  findDocuments: async (number) => tcs.filter((hit) => hit.documentNo === number),
  findCards: async (number) => cards.filter((hit) => hit.cardNo === number),
};
const service = createVerificationService({ repository, today: () => "2026-12-01" });

describe("verification service", () => {
  it("checks a certificate by code and shows no private details", async () => {
    const result = await service.verify({ code: "APZ2GYAZ", number: null, id: null });
    assert.deepEqual(result, {
      status: "VALID",
      kind: "STUDENTSHIP",
      number: "STD-2026-0001",
      issueDate: "2026-12-01",
      organizationName: "School Management System",
      branchName: "Mugda",
      holderName: "Abdullah",
      detail: "Class 4, section A, 2026",
      validUntil: null,
    });
    await assert.rejects(
      service.verify({ code: "WRONG123", number: null, id: null }),
      hasCode("VERIFICATION_NOT_FOUND"),
    );
  });

  it("needs the matching student ID for a TC number shared by branches", async () => {
    const result = await service.verify({
      code: null,
      number: "TC-2026-0001",
      id: "mugda-26-0001",
    });
    assert.equal(result.status, "CANCELLED");
    assert.equal(result.detail, "Class 4, section A, 2026, left on 2026-11-30");
    const other = await service.verify({ code: null, number: "TC-2026-0001", id: "NGANJ-26-0009" });
    assert.equal(other.branchName, "Narayanganj");
    await assert.rejects(
      service.verify({ code: null, number: "TC-2026-0001", id: "MUGDA-26-0002" }),
      hasCode("VERIFICATION_NOT_FOUND"),
    );
  });

  it("describes a transcript by its first and last year", async () => {
    const result = await service.verify({ code: "TRNC2345", number: null, id: null });
    assert.equal(result.kind, "TRANSCRIPT");
    assert.equal(result.detail, "Class 3 (2025) to Class 4 (2026), 2 years");
  });

  it("reports expired and replaced ID cards", async () => {
    const student = await service.verify({
      code: null,
      number: "IDC-2025-0001",
      id: "MUGDA-25-0001",
    });
    assert.equal(student.status, "EXPIRED");
    assert.equal(student.kind, "STUDENT_ID_CARD");
    assert.equal(student.validUntil, "2025-12-31");
    const staff = await service.verify({ code: null, number: "IDC-2026-0002", id: "t-1001" });
    assert.equal(staff.status, "REPLACED");
    assert.equal(staff.detail, "Teacher");
  });

  it("normalizes the query and needs a code or a number with an ID", () => {
    const parsed = verifySchema.query.parse({ code: " apz2 gyaz " });
    assert.equal(parsed.code, "APZ2GYAZ");
    assert.equal(verifySchema.query.safeParse({ number: "TC-2026-0001" }).success, false);
    assert.equal(verifySchema.query.safeParse({}).success, false);
  });

  it("accepts only the eight blood groups", () => {
    assert.equal(optionalBloodGroup.parse(" ab− "), "AB-");
    assert.equal(optionalBloodGroup.parse("o+"), "O+");
    assert.equal(optionalBloodGroup.parse(""), null);
    assert.equal(optionalBloodGroup.safeParse("B pos").success, false);
  });

  it("registers one public route", () => {
    assert.equal(router.stack.length, 1);
  });
});

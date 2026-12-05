import { describe, expect, it } from "vitest";
import { profileFormSchema, toProfileInput } from "@/features/students/client/student-profile";
import { type AdmissionFormValues, admissionFormSchema, toAdmissionInput } from "./admission-form";

const values: AdmissionFormValues = {
  applicantName: "Abdullah Rahman",
  applicantNameBn: "",
  birthCertificateNo: "",
  dateOfBirth: "2019-03-10",
  gender: "MALE",
  phone: "",
  email: "",
  fatherName: "Karim Rahman",
  fatherPhone: "01711000000",
  motherName: "",
  motherPhone: "",
  guardianRelation: "FATHER",
  guardianName: "Karim Rahman",
  guardianPhone: "01711000000",
  presentAddress: "",
  previousSchool: "",
  residentialStatus: "",
  isHifz: false,
  documentChecklist: ["Birth certificate"],
  academicYearId: "4fa07e95-ae99-4b4d-9bb5-cd415a6f7e55",
  appliedClassId: "3e9f6d84-9d88-4a3c-8aa4-bc304f5e6d44",
  appliedGroupStreamId: "",
  mediumId: "",
};

describe("admissionFormSchema", () => {
  it("accepts the approved mandatory fields and sends blanks as null", () => {
    const input = toAdmissionInput(values);
    expect(input.motherName).toBeNull();
    expect(input.residentialStatus).toBeNull();
    expect(input.documentChecklist).toEqual(["Birth certificate"]);
  });

  it.each(["applicantName", "dateOfBirth", "guardianName", "guardianPhone", "appliedClassId"] as const)(
    "requires %s",
    (field) => {
      expect(admissionFormSchema.safeParse({ ...values, [field]: "" }).success).toBe(false);
    },
  );

  it("accepts a 17-digit birth registration number typed with spaces or dashes", () => {
    const input = toAdmissionInput({ ...values, birthCertificateNo: "2019 1234-5678 90123" });
    expect(input.birthCertificateNo).toBe("20191234567890123");
    expect(toAdmissionInput(values).birthCertificateNo).toBeNull();
  });

  it.each(["1234", "2019123456789012A", "201912345678901234"])(
    "rejects birth registration number %j",
    (birthCertificateNo) => {
      expect(admissionFormSchema.safeParse({ ...values, birthCertificateNo }).success).toBe(false);
    },
  );

  it("rejects an invalid phone number", () => {
    expect(admissionFormSchema.safeParse({ ...values, fatherPhone: "abc" }).success).toBe(false);
  });
});

describe("profileFormSchema", () => {
  it("converts cleared optional fields to null", () => {
    const input = toProfileInput({
      fullName: "Abdullah",
      fullNameBn: "",
      birthCertificateNo: "",
      dateOfBirth: "",
      gender: "",
      bloodGroup: "",
      religion: "",
      nationality: "",
      phone: "",
      email: "",
      presentAddress: "",
      permanentAddress: "",
      previousSchool: "",
      residentialStatus: "DAY_CARE",
      isHifz: true,
      legacyStudentNo: "10015",
    });
    expect(input.gender).toBeNull();
    expect(input.dateOfBirth).toBeNull();
    expect(input.residentialStatus).toBe("DAY_CARE");
    expect(input.legacyStudentNo).toBe("10015");
  });

  it("requires a name", () => {
    expect(profileFormSchema.safeParse({ fullName: "" }).success).toBe(false);
  });
});

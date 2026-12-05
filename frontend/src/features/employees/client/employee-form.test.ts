import { describe, expect, it } from "vitest";
import { toQueryString } from "./employee-api";
import { employeeFormSchema, toEmployeeInput, type EmployeeFormValues } from "./employee-management";

const values = (overrides: Partial<EmployeeFormValues> = {}): EmployeeFormValues => ({
  employeeNo: "T-1001",
  firstName: "Abdul",
  lastName: "",
  employeeType: "TEACHER",
  employmentType: "",
  departmentId: "",
  designationId: "",
  shiftId: "",
  phone: "",
  email: "",
  dateOfBirth: "",
  gender: "",
  bloodGroup: "",
  nationalId: "",
  bankName: "",
  bankBranchName: "",
  bankAccountName: "",
  bankAccountNo: "",
  address: "",
  joiningDate: "",
  leavingDate: "",
  qualification: "",
  specialization: "",
  ...overrides,
});

describe("employee form", () => {
  it("sends empty optional fields as null so they can be cleared", () => {
    const input = toEmployeeInput(values({ lastName: "Karim", joiningDate: "2026-01-10" }));

    expect(input.lastName).toBe("Karim");
    expect(input.joiningDate).toBe("2026-01-10");
    expect(input.departmentId).toBeNull();
    expect(input.employmentType).toBeNull();
    expect(input.email).toBeNull();
    expect(input.gender).toBeNull();
  });

  it("rejects a leaving date before the joining date and an invalid phone", () => {
    expect(
      employeeFormSchema.safeParse(values({ joiningDate: "2026-05-01", leavingDate: "2026-04-01" }))
        .success,
    ).toBe(false);
    expect(employeeFormSchema.safeParse(values({ phone: "call me" })).success).toBe(false);
  });

  it("sends teacher profile fields for teachers and nulls them for staff", () => {
    const teacher = toEmployeeInput(values({ qualification: "Kamil", specialization: "" }));
    expect(teacher.qualification).toBe("Kamil");
    expect(teacher.specialization).toBeNull();

    const staff = toEmployeeInput(values({ employeeType: "STAFF", qualification: "Kamil" }));
    expect(staff.qualification).toBeNull();
  });

  it("sends the NID and account number, but never a masked value", () => {
    const full = toEmployeeInput(values({ nationalId: "1234567890", bankAccountNo: "20501230123456", bankName: "Islami Bank" }));
    expect(full.nationalId).toBe("1234567890");
    expect(full.bankAccountNo).toBe("20501230123456");
    expect(full.bankName).toBe("Islami Bank");
    const cleared = toEmployeeInput(values());
    expect(cleared.nationalId).toBeNull();
    expect(cleared.bankAccountNo).toBeNull();
    const masked = toEmployeeInput(values({ nationalId: "••••••7890", bankAccountNo: "••••3456" }));
    expect("nationalId" in masked).toBe(false);
    expect("bankAccountNo" in masked).toBe(false);
  });

  it("omits empty list filters from the query string", () => {
    expect(toQueryString({ page: 2, pageSize: 20, search: "" })).toBe("page=2&pageSize=20");
    expect(toQueryString({ page: 1, pageSize: 20, status: "ACTIVE" })).toBe(
      "page=1&pageSize=20&status=ACTIVE",
    );
  });
});

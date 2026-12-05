import { z } from "zod";
import { optionalBloodGroup } from "../../utility/fieldSchemas";

const branchParams = z.object({ branchId: z.uuid() });
const employeeParams = branchParams.extend({ employeeId: z.uuid() });

const statusSchema = z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]);
const employeeTypeSchema = z.enum(["TEACHER", "STAFF"]);
const employmentTypeSchema = z.enum(["PERMANENT", "CONTRACTUAL", "PART_TIME", "TEMPORARY"]);
const genderSchema = z.enum(["MALE", "FEMALE", "OTHER"]);

// Empty strings are normalized to null so a form can clear an optional value.
const optionalText = (maximumLength: number) =>
  z
    .string()
    .trim()
    .max(maximumLength)
    .transform((value) => value || null)
    .nullable()
    .optional();

const employeeNoSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/, "Use letters, numbers, slashes, hyphens, or underscores")
  .transform((value) => value.toUpperCase());

const phoneSchema = optionalText(20).refine(
  (value) => value === undefined || value === null || /^\+?[0-9][0-9 -]{5,19}$/.test(value),
  "Enter a valid phone number",
);

const emailSchema = optionalText(254)
  .refine(
    (value) => value === undefined || value === null || z.email().safeParse(value).success,
    "Enter a valid email address",
  )
  .transform((value) => (typeof value === "string" ? value.toLowerCase() : value));

const dateSchema = z.iso
  .date()
  .transform((value) => new Date(`${value}T00:00:00.000Z`))
  .nullable()
  .optional();

const optionalId = z.uuid().nullable().optional();

// Digits only: spaces and dashes are removed; empty clears the value. A masked
// value ("••••1234") is refused, so it can never overwrite the real number.
const optionalDigits = (valid: (digits: string) => boolean, message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(/[\s-]/g, ""))
    .refine((value) => value === "" || (/^\d+$/.test(value) && valid(value)), message)
    .transform((value) => value || null)
    .nullable()
    .optional();

// Bangladesh NIDs have 10 (smart card), 13 or 17 digits.
const nationalIdSchema = optionalDigits(
  (digits) => [10, 13, 17].includes(digits.length),
  "Enter the NID: 10, 13 or 17 digits",
);
const bankAccountNoSchema = optionalDigits(
  (digits) => digits.length >= 5 && digits.length <= 20,
  "Enter the account number: 5 to 20 digits",
);

const optionalFields = {
  lastName: optionalText(120),
  employmentType: employmentTypeSchema.nullable().optional(),
  departmentId: optionalId,
  designationId: optionalId,
  shiftId: optionalId,
  phone: phoneSchema,
  email: emailSchema,
  dateOfBirth: dateSchema,
  gender: genderSchema.nullable().optional(),
  bloodGroup: optionalBloodGroup,
  nationalId: nationalIdSchema,
  bankName: optionalText(100),
  bankBranchName: optionalText(100),
  bankAccountName: optionalText(120),
  bankAccountNo: bankAccountNoSchema,
  address: optionalText(500),
  qualification: optionalText(200),
  specialization: optionalText(200),
  joiningDate: dateSchema,
  leavingDate: dateSchema,
};

const leavingAfterJoining = (value: {
  joiningDate?: Date | null | undefined;
  leavingDate?: Date | null | undefined;
}) => !value.joiningDate || !value.leavingDate || value.joiningDate <= value.leavingDate;

const createEmployeeSchema = {
  params: branchParams,
  body: z
    .object({
      employeeNo: employeeNoSchema,
      firstName: z.string().trim().min(1, "First name is required").max(120),
      employeeType: employeeTypeSchema,
      ...optionalFields,
    })
    .refine(leavingAfterJoining, {
      message: "Leaving date must be on or after joining date",
      path: ["leavingDate"],
    }),
} as const;

const updateEmployeeSchema = {
  params: employeeParams,
  body: z
    .object({
      employeeNo: employeeNoSchema.optional(),
      firstName: z.string().trim().min(1, "First name is required").max(120).optional(),
      employeeType: employeeTypeSchema.optional(),
      ...optionalFields,
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one employee field to update",
    })
    .refine(leavingAfterJoining, {
      message: "Leaving date must be on or after joining date",
      path: ["leavingDate"],
    }),
} as const;

const employeeParamsSchema = { params: employeeParams } as const;

const listEmployeesSchema = {
  params: branchParams,
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    search: z
      .string()
      .trim()
      .max(100)
      .transform((value) => value || undefined)
      .optional(),
    status: statusSchema.optional(),
    employeeType: employeeTypeSchema.optional(),
    departmentId: z.uuid().optional(),
    designationId: z.uuid().optional(),
    shiftId: z.uuid().optional(),
    gender: genderSchema.optional(),
  }),
} as const;

export { createEmployeeSchema, employeeParamsSchema, listEmployeesSchema, updateEmployeeSchema };

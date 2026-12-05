import { z } from "zod";
import { pageQuery } from "../../utility/fieldSchemas";

const userParams = z.object({ userId: z.uuid() });
const grantParams = userParams.extend({ grantId: z.uuid() });

const name = z.string().trim().min(1, "Name is required").max(120);

// Stored lower-cased because sign-in lower-cases the identity it receives.
const email = z
  .string()
  .trim()
  .max(254)
  .transform((value) => value.toLowerCase() || null)
  .refine(
    (value) => value === null || z.email().safeParse(value).success,
    "Enter a valid email address",
  )
  .nullable()
  .optional();

// Spaces and dashes are removed so the stored value matches what users type
// at sign-in in the common "01711-223344" / "+880 1711 223344" forms.
const phone = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, "") || null)
  .refine((value) => value === null || /^\+?[0-9]{6,15}$/.test(value), "Enter a valid phone number")
  .nullable()
  .optional();

const statusSchema = z.enum(["ACTIVE", "INVITED", "SUSPENDED", "DISABLED"]);

const listUsersSchema = {
  query: z.object({
    ...pageQuery,
    status: statusSchema.optional(),
    branchId: z.uuid().optional(),
  }),
} as const;

const userParamsSchema = { params: userParams } as const;

const createUserSchema = {
  body: z.object({
    name,
    email,
    phone,
    branchIds: z.array(z.uuid()).min(1, "Choose at least one branch").max(20),
    defaultBranchId: z.uuid().optional(),
    employeeId: z.uuid().nullable().optional(),
  }),
} as const;

const updateUserSchema = {
  params: userParams,
  body: z
    .object({ name: name.optional(), email, phone })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one field to update",
    }),
} as const;

const setBranchesSchema = {
  params: userParams,
  body: z.object({
    branchIds: z.array(z.uuid()).min(1, "Keep at least one branch").max(20),
    defaultBranchId: z.uuid().optional(),
  }),
} as const;

const grantRoleSchema = {
  params: userParams,
  body: z.object({
    roleId: z.uuid(),
    // null = organization-wide grant
    branchId: z.uuid().nullable(),
  }),
} as const;

const grantParamsSchema = { params: grantParams } as const;

const linkEmployeeSchema = {
  params: userParams,
  body: z.object({ employeeId: z.uuid().nullable() }),
} as const;

const linkableEmployeesSchema = {
  query: z.object({
    branchId: z.uuid(),
    search: z
      .string()
      .trim()
      .max(100)
      .transform((value) => value || undefined)
      .optional(),
  }),
} as const;

export {
  createUserSchema,
  grantParamsSchema,
  grantRoleSchema,
  linkableEmployeesSchema,
  linkEmployeeSchema,
  listUsersSchema,
  setBranchesSchema,
  updateUserSchema,
  userParamsSchema,
};

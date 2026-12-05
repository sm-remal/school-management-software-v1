import { z } from "zod";
import { isPermissionCode, type PermissionCode } from "../roles-permissions/permission-catalogue";

const roleParams = z.object({ roleId: z.uuid() });

const permissionCodes = z
  .array(z.string().refine(isPermissionCode, { message: "Unknown permission code" }))
  .min(1, "Choose at least one permission")
  .max(200)
  .transform((codes) => [...new Set(codes)] as PermissionCode[]);

const name = z.string().trim().min(2, "Name is required").max(80);
const description = z
  .string()
  .trim()
  .max(300)
  .transform((value) => value || null)
  .nullable()
  .optional();

const createRoleSchema = {
  body: z.object({
    // Stable identifier used by configuration and reports; cannot change later.
    code: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(
        z
          .string()
          .regex(/^[A-Z][A-Z0-9_]{1,39}$/, "Use 2–40 capital letters, digits, or underscores"),
      ),
    name,
    description,
    permissionCodes,
  }),
} as const;

const updateRoleSchema = {
  params: roleParams,
  body: z
    .object({ name: name.optional(), description, permissionCodes: permissionCodes.optional() })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one field to update",
    }),
} as const;

const roleParamsSchema = { params: roleParams } as const;

export { createRoleSchema, roleParamsSchema, updateRoleSchema };

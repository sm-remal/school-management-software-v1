import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { isPermissionCode, type PermissionCode } from "./permission-catalogue";

const codePattern = /^[A-Z][A-Z0-9_]*$/;

const optionalText = z.string().trim().min(1).optional();
const permissionCodeSchema = z.custom<PermissionCode>(
  (value) => typeof value === "string" && isPermissionCode(value),
  "Permission code is not registered in the approved catalogue",
);

const organizationSchema = z.object({
  name: z.string().trim().min(1),
  legalName: optionalText,
  code: z.string().trim().regex(codePattern),
  email: z.string().trim().email().optional(),
  phone: optionalText,
  website: z.string().trim().url().optional(),
  address: optionalText,
  timezone: z.string().trim().min(1).default("Asia/Dhaka"),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/)
    .default("BDT"),
});

const branchSchema = z.object({
  code: z.string().trim().regex(codePattern),
  name: z.string().trim().min(1),
  email: z.string().trim().email().optional(),
  phone: optionalText,
  address: optionalText,
  city: optionalText,
  isHeadOffice: z.boolean().default(false),
});

const roleSchema = z.object({
  code: z.string().trim().regex(codePattern),
  name: z.string().trim().min(1),
  description: optionalText,
  isSystem: z.boolean().default(false),
  permissionCodes: z.array(permissionCodeSchema).min(1),
});

const initialAdminSchema = z
  .object({
    name: z.string().trim().min(1),
    email: z.string().trim().email().optional(),
    phone: optionalText,
    roleCode: z.string().trim().regex(codePattern),
    roleScope: z.enum(["global", "branch"]),
    branchCodes: z.array(z.string().trim().regex(codePattern)).min(1),
    defaultBranchCode: z.string().trim().regex(codePattern),
  })
  .refine((admin) => admin.email !== undefined || admin.phone !== undefined, {
    message: "Initial admin requires an email address or phone number",
    path: ["email"],
  });

const bootstrapManifestSchema = z
  .object({
    organization: organizationSchema,
    branches: z.array(branchSchema).min(1),
    roles: z.array(roleSchema).min(1),
    initialAdmin: initialAdminSchema,
  })
  .superRefine((manifest, context) => {
    const branchCodes = manifest.branches.map((branch) => branch.code);
    const roleCodes = manifest.roles.map((role) => role.code);

    addDuplicateIssues(branchCodes, "branches", context);
    addDuplicateIssues(roleCodes, "roles", context);

    if (manifest.branches.filter((branch) => branch.isHeadOffice).length !== 1) {
      context.addIssue({
        code: "custom",
        message: "Exactly one branch must be marked as Head Office",
        path: ["branches"],
      });
    }

    const selectedRole = manifest.roles.find(
      (role) => role.code === manifest.initialAdmin.roleCode,
    );

    if (!selectedRole) {
      context.addIssue({
        code: "custom",
        message: "Initial admin roleCode must reference a configured role",
        path: ["initialAdmin", "roleCode"],
      });
    } else if (manifest.initialAdmin.roleScope === "global" && !selectedRole.isSystem) {
      context.addIssue({
        code: "custom",
        message: "A global initial-admin role must be marked as a system role",
        path: ["initialAdmin", "roleCode"],
      });
    }

    const knownBranchCodes = new Set(branchCodes);
    for (const [index, branchCode] of manifest.initialAdmin.branchCodes.entries()) {
      if (!knownBranchCodes.has(branchCode)) {
        context.addIssue({
          code: "custom",
          message: "Initial admin branchCode must reference a configured branch",
          path: ["initialAdmin", "branchCodes", index],
        });
      }
    }

    if (!manifest.initialAdmin.branchCodes.includes(manifest.initialAdmin.defaultBranchCode)) {
      context.addIssue({
        code: "custom",
        message: "defaultBranchCode must be included in initialAdmin.branchCodes",
        path: ["initialAdmin", "defaultBranchCode"],
      });
    }

    for (const [index, role] of manifest.roles.entries()) {
      addDuplicateIssues(role.permissionCodes, `roles.${index}.permissionCodes`, context);
    }
  });

type BootstrapManifest = z.infer<typeof bootstrapManifestSchema>;

class BootstrapManifestError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly z.core.$ZodIssue[]) {
    const safeIssues = issues.map((issue) => {
      const location = issue.path.length > 0 ? issue.path.join(".") : "manifest";
      return `${location}: ${issue.message}`;
    });

    super(`Invalid bootstrap manifest:\n- ${safeIssues.join("\n- ")}`);
    this.name = "BootstrapManifestError";
    this.issues = Object.freeze(safeIssues);
  }
}

function addDuplicateIssues(
  values: readonly string[],
  pathPrefix: string,
  context: z.RefinementCtx,
): void {
  const seen = new Set<string>();

  for (const [index, value] of values.entries()) {
    if (seen.has(value)) {
      context.addIssue({
        code: "custom",
        message: `Duplicate value: ${value}`,
        path: [...pathPrefix.split("."), index],
      });
    }

    seen.add(value);
  }
}

const parseBootstrapManifest = (input: unknown): BootstrapManifest => {
  const result = bootstrapManifestSchema.safeParse(input);

  if (!result.success) {
    throw new BootstrapManifestError(result.error.issues);
  }

  return result.data;
};

const loadBootstrapManifest = async (manifestPath: string): Promise<BootstrapManifest> => {
  const absolutePath = path.resolve(process.cwd(), manifestPath);
  const contents = await readFile(absolutePath, "utf8");
  let input: unknown;

  try {
    input = JSON.parse(contents);
  } catch {
    throw new BootstrapManifestError([
      { code: "custom", message: "Manifest must contain valid JSON", path: [] },
    ]);
  }

  return parseBootstrapManifest(input);
};

export { BootstrapManifestError, loadBootstrapManifest, parseBootstrapManifest };
export type { BootstrapManifest };

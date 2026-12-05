import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const departmentParams = branchParams.extend({ departmentId: z.uuid() });
const name = z.string().trim().min(1, "Department name is required").max(120);

const createDepartmentSchema = { params: branchParams, body: z.object({ name }) } as const;
const updateDepartmentSchema = { params: departmentParams, body: z.object({ name }) } as const;
const departmentParamsSchema = { params: departmentParams } as const;
const listDepartmentsSchema = {
  params: branchParams,
  query: z.object({ status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional() }),
} as const;

export {
  createDepartmentSchema,
  departmentParamsSchema,
  listDepartmentsSchema,
  updateDepartmentSchema,
};

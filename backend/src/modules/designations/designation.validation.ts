import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const designationParams = branchParams.extend({ designationId: z.uuid() });
const name = z.string().trim().min(1, "Designation name is required").max(120);

const createDesignationSchema = { params: branchParams, body: z.object({ name }) } as const;
const updateDesignationSchema = { params: designationParams, body: z.object({ name }) } as const;
const designationParamsSchema = { params: designationParams } as const;
const listDesignationsSchema = {
  params: branchParams,
  query: z.object({ status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).optional() }),
} as const;

export {
  createDesignationSchema,
  designationParamsSchema,
  listDesignationsSchema,
  updateDesignationSchema,
};

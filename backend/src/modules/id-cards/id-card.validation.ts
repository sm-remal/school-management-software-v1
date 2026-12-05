import { z } from "zod";
import { MAX_PRINT } from "./id-card.service";

const optionalId = z
  .uuid()
  .nullable()
  .optional()
  .transform((value) => value ?? null);

const branchParams = z.object({ branchId: z.uuid() });
const cardParams = z.object({ branchId: z.uuid(), cardId: z.uuid() });

const listStudentsSchema = {
  params: branchParams,
  query: z.object({
    academicYearId: optionalId,
    classId: optionalId,
    sectionId: optionalId,
  }),
} as const;

const listEmployeesSchema = { params: branchParams } as const;

const printStudentsSchema = {
  params: branchParams,
  body: z.object({
    academicYearId: optionalId,
    studentIds: z.array(z.uuid()).min(1).max(MAX_PRINT),
  }),
} as const;

const printEmployeesSchema = {
  params: branchParams,
  body: z.object({
    employeeIds: z.array(z.uuid()).min(1).max(MAX_PRINT),
  }),
} as const;

const replaceSchema = {
  params: cardParams,
  body: z.object({ reason: z.string().trim().min(3).max(500) }),
} as const;

export {
  listEmployeesSchema,
  listStudentsSchema,
  printEmployeesSchema,
  printStudentsSchema,
  replaceSchema,
};

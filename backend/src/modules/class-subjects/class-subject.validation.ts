import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const classSubjectParams = branchParams.extend({ classSubjectId: z.uuid() });
const subjectRole = z.enum(["COMPULSORY", "OPTIONAL", "FOURTH"]);

const createClassSubjectSchema = {
  params: branchParams,
  body: z.object({
    academicYearId: z.uuid(),
    classId: z.uuid(),
    subjectId: z.uuid(),
    role: subjectRole.default("COMPULSORY"),
  }),
} as const;

const updateClassSubjectSchema = {
  params: classSubjectParams,
  body: z.object({ role: subjectRole }),
} as const;

const classSubjectParamsSchema = { params: classSubjectParams } as const;

const listClassSubjectsSchema = {
  params: branchParams,
  query: z.object({
    academicYearId: z.uuid().optional(),
    classId: z.uuid().optional(),
  }),
} as const;

export {
  classSubjectParamsSchema,
  createClassSubjectSchema,
  listClassSubjectsSchema,
  updateClassSubjectSchema,
};

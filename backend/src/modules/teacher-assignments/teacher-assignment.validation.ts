import { z } from "zod";

const branchParams = z.object({ branchId: z.uuid() });
const assignmentParams = branchParams.extend({ assignmentId: z.uuid() });

const listTeacherAssignmentsSchema = {
  params: branchParams,
  query: z
    .object({
      sectionId: z.uuid().optional(),
      employeeId: z.uuid().optional(),
      academicYearId: z.uuid().optional(),
    })
    .refine((value) => value.sectionId !== undefined || value.employeeId !== undefined, {
      message: "Filter by sectionId or employeeId",
      path: ["sectionId"],
    }),
} as const;

const listTeachersSchema = { params: branchParams } as const;

// The academic year is intentionally not accepted: it is derived from the
// section on the server so a client cannot pair a section with another year.
const createTeacherAssignmentSchema = {
  params: branchParams,
  body: z.object({
    sectionId: z.uuid(),
    subjectId: z.uuid(),
    employeeId: z.uuid(),
  }),
} as const;

const teacherAssignmentParamsSchema = { params: assignmentParams } as const;

export {
  createTeacherAssignmentSchema,
  listTeacherAssignmentsSchema,
  listTeachersSchema,
  teacherAssignmentParamsSchema,
};

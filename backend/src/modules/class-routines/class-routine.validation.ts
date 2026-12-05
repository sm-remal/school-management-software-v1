import { z } from "zod";
import { requiredDate } from "../../utility/fieldSchemas";
import { daysOfWeek } from "./class-routine.interface";

const branchParams = z.object({ branchId: z.uuid() });
const routineParams = branchParams.extend({ routineId: z.uuid() });

const room = z.string().trim().min(1).max(60).nullable().optional();

const listClassRoutinesSchema = {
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

// The academic year and class are intentionally not accepted: they are derived
// from the section on the server.
const createClassRoutineSchema = {
  params: branchParams,
  body: z.object({
    sectionId: z.uuid(),
    dayOfWeek: z.enum(daysOfWeek),
    periodId: z.uuid(),
    subjectId: z.uuid(),
    teacherEmployeeId: z.uuid().nullable().optional(),
    room,
  }),
} as const;

// Day and period are not editable; move an entry by deleting and re-creating it.
const updateClassRoutineSchema = {
  params: routineParams,
  body: z
    .object({
      subjectId: z.uuid().optional(),
      teacherEmployeeId: z.uuid().nullable().optional(),
      room,
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one routine field to update",
    }),
} as const;

const classRoutineParamsSchema = { params: routineParams } as const;

// ------------------------------------------------- substitutes (task 6.3)

const substituteDaySchema = {
  params: branchParams,
  query: z.object({ date: requiredDate }),
} as const;

const availableTeachersSchema = {
  params: branchParams,
  query: z.object({ date: requiredDate, routineId: z.uuid() }),
} as const;

const assignSubstituteSchema = {
  params: branchParams,
  body: z.object({ routineId: z.uuid(), date: requiredDate, teacherEmployeeId: z.uuid() }),
} as const;

const substituteParamsSchema = {
  params: branchParams.extend({ substituteId: z.uuid() }),
} as const;

export {
  assignSubstituteSchema,
  availableTeachersSchema,
  classRoutineParamsSchema,
  createClassRoutineSchema,
  listClassRoutinesSchema,
  substituteDaySchema,
  substituteParamsSchema,
  updateClassRoutineSchema,
};

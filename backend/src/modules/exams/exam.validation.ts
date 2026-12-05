import { z } from "zod";
import { optionalDate, requiredDate } from "../../utility/fieldSchemas";

const branchParams = z.object({ branchId: z.uuid() });
const semesterParams = branchParams.extend({ semesterId: z.uuid() });
const examTypeParams = branchParams.extend({ examTypeId: z.uuid() });
const examParams = branchParams.extend({ examId: z.uuid() });

const name = z.string().trim().min(1).max(100);

type DateBounds = { startDate?: Date | null | undefined; endDate?: Date | null | undefined };
const dateOrder = (value: DateBounds) =>
  !value.startDate || !value.endDate || value.startDate <= value.endDate;
const dateOrderMessage = {
  message: "The end date must be on or after the start date",
  path: ["endDate"],
};
const someField = (value: Record<string, unknown>) =>
  Object.values(value).some((entry) => entry !== undefined);

// ---------------------------------------------------------------- semesters

const sequence = z.int().min(1).max(12);

const listSemestersSchema = {
  params: branchParams,
  query: z.object({ academicYearId: z.uuid() }),
} as const;

const createSemesterSchema = {
  params: branchParams,
  body: z
    .object({
      academicYearId: z.uuid(),
      name,
      sequence,
      startDate: optionalDate,
      endDate: optionalDate,
    })
    .refine(dateOrder, dateOrderMessage),
} as const;

const standardSemestersSchema = {
  params: branchParams,
  body: z.object({ academicYearId: z.uuid() }),
} as const;

const updateSemesterSchema = {
  params: semesterParams,
  body: z
    .object({
      name: name.optional(),
      sequence: sequence.optional(),
      startDate: optionalDate,
      endDate: optionalDate,
    })
    .refine(someField, { message: "Provide at least one semester field to update" })
    .refine(dateOrder, dateOrderMessage),
} as const;

const semesterParamsSchema = { params: semesterParams } as const;

// --------------------------------------------------------------- exam types

const listExamTypesSchema = { params: branchParams } as const;

const createExamTypeSchema = {
  params: branchParams,
  body: z.object({
    name: z.string().trim().min(1).max(60),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9_]{1,29}$/, "Use 2 to 30 capital letters, digits or underscores"),
  }),
} as const;

const updateExamTypeSchema = {
  params: examTypeParams,
  body: z
    .object({
      name: z.string().trim().min(1).max(60).optional(),
      status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    })
    .refine(someField, { message: "Provide a name or a status" }),
} as const;

// -------------------------------------------------------------------- exams

const examStatus = z.enum(["DRAFT", "SCHEDULED", "ONGOING", "COMPLETED", "PUBLISHED", "CANCELLED"]);

const listExamsSchema = {
  params: branchParams,
  query: z.object({
    academicYearId: z.uuid(),
    semesterId: z.uuid().optional(),
    classId: z.uuid().optional(),
    status: examStatus.optional(),
  }),
} as const;

const createExamSchema = {
  params: branchParams,
  body: z
    .object({
      academicYearId: z.uuid(),
      semesterId: z.uuid().nullable().optional(),
      examTypeId: z.uuid(),
      name,
      classIds: z.array(z.uuid()).min(1).max(50),
      startDate: optionalDate,
      endDate: optionalDate,
    })
    .refine(dateOrder, dateOrderMessage),
} as const;

const updateExamSchema = {
  params: examParams,
  body: z
    .object({
      name: name.optional(),
      semesterId: z.uuid().nullable().optional(),
      examTypeId: z.uuid().optional(),
      startDate: optionalDate,
      endDate: optionalDate,
    })
    .refine(someField, { message: "Provide at least one exam field to update" })
    .refine(dateOrder, dateOrderMessage),
} as const;

const examStatusSchema = {
  params: examParams,
  body: z.object({ status: z.enum(["DRAFT", "SCHEDULED", "CANCELLED"]) }),
} as const;

const examParamsSchema = { params: examParams } as const;

// ------------------------------------------------------------ exam subjects

const examSubjectParams = examParams.extend({ examSubjectId: z.uuid() });

// 24-hour HH:MM, matching the ExamSubject time format checks.
const time = z
  .string()
  .trim()
  .regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/, "Use 24-hour HH:MM time")
  .nullable()
  .optional();

const room = z
  .string()
  .trim()
  .max(50)
  .transform((value) => value || null)
  .nullable()
  .optional();

const cqFullMarks = z.int().min(1).max(200);
const mcqFullMarks = z.int().min(1).max(100).nullable().optional();
const passMarks = z.int().min(0).max(300).optional();

type TimeBounds = { startTime?: string | null | undefined; endTime?: string | null | undefined };
const timePair = (value: TimeBounds) => !value.startTime === !value.endTime;
const timeOrder = (value: TimeBounds) =>
  !value.startTime || !value.endTime || value.startTime < value.endTime;
const timePairMessage = { message: "Give both the start and the end time", path: ["endTime"] };
const timeOrderMessage = {
  message: "The end time must be after the start time",
  path: ["endTime"],
};

const schedule = { examDate: optionalDate, startTime: time, endTime: time, room };

const listExamSubjectsSchema = { params: examParams } as const;

const addExamSubjectSchema = {
  params: examParams,
  body: z
    .object({ subjectId: z.uuid(), cqFullMarks, mcqFullMarks, passMarks, ...schedule })
    .refine(timePair, timePairMessage)
    .refine(timeOrder, timeOrderMessage),
} as const;

const addAllExamSubjectsSchema = {
  params: examParams,
  body: z.object({ cqFullMarks: cqFullMarks.default(100), mcqFullMarks, passMarks }),
} as const;

const updateExamSubjectSchema = {
  params: examSubjectParams,
  body: z
    .object({ cqFullMarks: cqFullMarks.optional(), mcqFullMarks, passMarks, ...schedule })
    .refine(someField, { message: "Provide at least one field to update" })
    // A time change sends both times, so the pair can be checked here.
    .refine(
      (value) => (value.startTime === undefined) === (value.endTime === undefined),
      timePairMessage,
    )
    .refine(timePair, timePairMessage)
    .refine(timeOrder, timeOrderMessage),
} as const;

const examSubjectParamsSchema = { params: examSubjectParams } as const;

// ----------------------------------------------------------- grading scales

const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const twoDecimalsMessage = { message: "Use at most two decimal places" };

const gradeBand = z.object({
  grade: z.string().trim().min(1).max(5),
  minPercent: z.number().min(0).max(100).refine(twoDecimals, twoDecimalsMessage),
  gradePoint: z.number().min(0).max(10).refine(twoDecimals, twoDecimalsMessage),
});
const gradeBands = z.array(gradeBand).min(2).max(15);
const gradingScaleParams = z.object({ scaleId: z.uuid() });

const createGradingScaleSchema = {
  body: z.object({ name, effectiveFrom: requiredDate, bands: gradeBands }),
} as const;

const updateGradingScaleSchema = {
  params: gradingScaleParams,
  body: z
    .object({ name: name.optional(), bands: gradeBands.optional() })
    .refine(someField, { message: "Provide a name or the grades" }),
} as const;

const gradingScaleParamsSchema = { params: gradingScaleParams } as const;

export {
  addAllExamSubjectsSchema,
  addExamSubjectSchema,
  createExamSchema,
  createExamTypeSchema,
  createGradingScaleSchema,
  createSemesterSchema,
  examParamsSchema,
  examStatusSchema,
  examSubjectParamsSchema,
  gradingScaleParamsSchema,
  listExamSubjectsSchema,
  listExamsSchema,
  listExamTypesSchema,
  listSemestersSchema,
  semesterParamsSchema,
  standardSemestersSchema,
  updateExamSchema,
  updateExamSubjectSchema,
  updateExamTypeSchema,
  updateGradingScaleSchema,
  updateSemesterSchema,
};

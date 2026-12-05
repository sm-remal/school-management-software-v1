import { z } from "zod";
import { optionalDate } from "../../utility/fieldSchemas";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

const branchParams = z.object({ branchId: z.uuid() });
const syllabusParams = z.object({ branchId: z.uuid(), syllabusId: z.uuid() });

const optionsSchema = { params: branchParams } as const;
const listSchema = {
  params: branchParams,
  query: z.object({
    academicYearId: z.uuid().optional(),
    classId: z.uuid().optional(),
    subjectId: z.uuid().optional(),
  }),
} as const;
const createSchema = {
  params: branchParams,
  body: z.object({
    academicYearId: z.uuid(),
    classId: z.uuid(),
    subjectId: z.uuid(),
    title: z.string().trim().min(2, "Give the syllabus a title").max(150),
    description: optionalText(2000),
    isPublished: z.boolean().default(false),
  }),
} as const;
const updateSchema = {
  params: syllabusParams,
  body: z
    .object({
      title: z.string().trim().min(2, "Give the syllabus a title").max(150).optional(),
      description: optionalText(2000),
      isPublished: z.boolean().optional(),
    })
    .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" }),
} as const;
const syllabusSchema = { params: syllabusParams } as const;

// ------------------------------------------------------------- class notes

// Only web links (never javascript:, data:, file: ...).
const linkUrl = z
  .string()
  .trim()
  .max(500)
  .transform((value) => value || null)
  .nullable()
  .optional()
  .refine((value) => value == null || /^https?:\/\/[^\s]+$/i.test(value), {
    message: "Enter a full web link starting with http:// or https://",
  });

const noteParams = z.object({ branchId: z.uuid(), noteId: z.uuid() });
const noteSchema = { params: noteParams } as const;
const noteListSchema = {
  params: branchParams,
  query: z.object({
    academicYearId: z.uuid().optional(),
    classId: z.uuid().optional(),
    sectionId: z.uuid().optional(),
    subjectId: z.uuid().optional(),
  }),
} as const;
const noteRange = (value: {
  availableFrom?: Date | null | undefined;
  availableTo?: Date | null | undefined;
}) => !value.availableFrom || !value.availableTo || value.availableTo >= value.availableFrom;
const noteCreateSchema = {
  params: branchParams,
  body: z
    .object({
      sectionId: z.uuid(),
      subjectId: z.uuid(),
      title: z.string().trim().min(2, "Give the note a title").max(150),
      content: optionalText(5000),
      linkUrl,
      availableFrom: optionalDate,
      availableTo: optionalDate,
      isPublished: z.boolean().default(false),
    })
    .refine(noteRange, {
      message: "The end date must be on or after the start date",
      path: ["availableTo"],
    }),
} as const;
const noteUpdateSchema = {
  params: noteParams,
  body: z
    .object({
      title: z.string().trim().min(2, "Give the note a title").max(150).optional(),
      content: optionalText(5000),
      linkUrl,
      availableFrom: optionalDate,
      availableTo: optionalDate,
      isPublished: z.boolean().optional(),
    })
    .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" })
    .refine(noteRange, {
      message: "The end date must be on or after the start date",
      path: ["availableTo"],
    }),
} as const;

export {
  createSchema,
  listSchema,
  noteCreateSchema,
  noteListSchema,
  noteSchema,
  noteUpdateSchema,
  optionsSchema,
  syllabusSchema,
  updateSchema,
};

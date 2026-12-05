import { z } from "zod";

// Codes and numbers are matched in upper case with spaces removed, so
// "apz2 gyaz" finds "APZ2GYAZ".
const squeezed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value.replace(/\s+/g, "").toUpperCase() || null)
    .nullable()
    .optional()
    .transform((value) => value ?? null);

const verifySchema = {
  query: z
    .object({
      code: squeezed(20),
      number: squeezed(30),
      id: z
        .string()
        .trim()
        .max(40)
        .transform((value) => value || null)
        .nullable()
        .optional()
        .transform((value) => value ?? null),
    })
    .refine((query) => query.code !== null || (query.number !== null && query.id !== null), {
      message: "Give the verification code, or the document number with the student or employee ID",
    }),
} as const;

export { verifySchema };

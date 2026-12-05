import { z } from "zod";
import {
  genderSchema,
  guardianRelationSchema,
  optionalBirthRegistration,
  optionalBloodGroup,
  optionalDate,
  optionalEmail,
  optionalPhone,
  optionalText,
  pageQuery,
  requiredPhone,
  residentialStatusSchema,
} from "../../utility/fieldSchemas";

const branchParams = z.object({ branchId: z.uuid() });
const studentParams = branchParams.extend({ studentId: z.uuid() });
const guardianParams = studentParams.extend({ guardianId: z.uuid() });

const statusSchema = z.enum(["ACTIVE", "INACTIVE", "GRADUATED", "TRANSFERRED_WITHIN_ORG", "LEFT"]);
const name = z.string().trim().min(1).max(160);

const listStudentsSchema = {
  params: branchParams,
  query: z.object({
    ...pageQuery,
    status: statusSchema.optional(),
    gender: genderSchema.optional(),
    residentialStatus: residentialStatusSchema.optional(),
    isHifz: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    academicYearId: z.uuid().optional(),
    classId: z.uuid().optional(),
    sectionId: z.uuid().optional(),
  }),
} as const;

const studentParamsSchema = { params: studentParams } as const;

const updateStudentSchema = {
  params: studentParams,
  body: z
    .object({
      fullName: name.optional(),
      fullNameBn: optionalText(160),
      birthCertificateNo: optionalBirthRegistration,
      dateOfBirth: optionalDate,
      gender: genderSchema.nullable().optional(),
      bloodGroup: optionalBloodGroup,
      religion: optionalText(40),
      nationality: optionalText(60),
      phone: optionalPhone,
      email: optionalEmail,
      presentAddress: optionalText(500),
      permanentAddress: optionalText(500),
      previousSchool: optionalText(200),
      residentialStatus: residentialStatusSchema.nullable().optional(),
      isHifz: z.boolean().optional(),
      legacyStudentNo: optionalText(40),
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one student field to update",
    }),
} as const;

const guardianFields = {
  email: optionalEmail,
  occupation: optionalText(120),
  address: optionalText(500),
};

const addGuardianSchema = {
  params: studentParams,
  body: z.object({
    name,
    phone: requiredPhone,
    relation: guardianRelationSchema,
    isPrimary: z.boolean().optional(),
    ...guardianFields,
  }),
} as const;

const updateGuardianSchema = {
  params: guardianParams,
  body: z
    .object({
      name: name.optional(),
      phone: optionalPhone,
      relation: guardianRelationSchema.optional(),
      isPrimary: z.boolean().optional(),
      ...guardianFields,
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one guardian field to update",
    }),
} as const;

const updateEnrollmentSchema = {
  params: studentParams,
  body: z
    .object({
      sectionId: z.uuid().nullable().optional(),
      rollNumber: optionalText(20),
    })
    .refine((value) => value.sectionId !== undefined || value.rollNumber !== undefined, {
      message: "Provide a section or roll number",
    }),
} as const;

export {
  addGuardianSchema,
  listStudentsSchema,
  studentParamsSchema,
  updateEnrollmentSchema,
  updateGuardianSchema,
  updateStudentSchema,
};

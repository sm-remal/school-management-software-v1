import { z } from "zod";
import {
  genderSchema,
  guardianRelationSchema,
  optionalBirthRegistration,
  optionalEmail,
  optionalPhone,
  optionalText,
  pageQuery,
  requiredDate,
  requiredPhone,
  residentialStatusSchema,
} from "../../utility/fieldSchemas";

const branchParams = z.object({ branchId: z.uuid() });
const admissionParams = branchParams.extend({ admissionId: z.uuid() });

const statusSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "ENROLLED",
  "CANCELLED",
]);

const name = z.string().trim().min(1).max(160);

// Free-text names of documents received at the office (checklist only; no files yet).
const documentChecklist = z
  .array(z.string().trim().min(1).max(80))
  .max(20)
  .transform((items) => [...new Set(items)]);

const requiredFields = {
  applicantName: name,
  dateOfBirth: requiredDate,
  gender: genderSchema,
  guardianName: name,
  guardianPhone: requiredPhone,
  academicYearId: z.uuid(),
  appliedClassId: z.uuid(),
};

const optionalFields = {
  applicantNameBn: optionalText(160),
  birthCertificateNo: optionalBirthRegistration,
  phone: optionalPhone,
  email: optionalEmail,
  fatherName: optionalText(160),
  fatherPhone: optionalPhone,
  motherName: optionalText(160),
  motherPhone: optionalPhone,
  guardianRelation: guardianRelationSchema.nullable().optional(),
  presentAddress: optionalText(500),
  previousSchool: optionalText(200),
  residentialStatus: residentialStatusSchema.nullable().optional(),
  isHifz: z.boolean().optional(),
  documentChecklist: documentChecklist.optional(),
  appliedGroupStreamId: z.uuid().nullable().optional(),
  mediumId: z.uuid().nullable().optional(),
};

const createAdmissionSchema = {
  params: branchParams,
  body: z.object({ ...requiredFields, ...optionalFields }),
} as const;

const updateAdmissionSchema = {
  params: admissionParams,
  body: z
    .object({
      applicantName: requiredFields.applicantName.optional(),
      dateOfBirth: requiredFields.dateOfBirth.optional(),
      gender: requiredFields.gender.optional(),
      guardianName: requiredFields.guardianName.optional(),
      guardianPhone: requiredFields.guardianPhone.optional(),
      academicYearId: requiredFields.academicYearId.optional(),
      appliedClassId: requiredFields.appliedClassId.optional(),
      ...optionalFields,
    })
    .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
      message: "Provide at least one admission field to update",
    }),
} as const;

const listAdmissionsSchema = {
  params: branchParams,
  query: z.object({
    ...pageQuery,
    status: statusSchema.optional(),
    academicYearId: z.uuid().optional(),
    appliedClassId: z.uuid().optional(),
  }),
} as const;

const admissionParamsSchema = { params: admissionParams } as const;

const reviewSchema = {
  params: admissionParams,
  body: z.object({ remarks: optionalText(500) }),
} as const;

const rejectSchema = {
  params: admissionParams,
  body: z.object({ remarks: z.string().trim().min(1, "Give a reason for rejection").max(500) }),
} as const;

const enrollSchema = {
  params: admissionParams,
  body: z
    .object({
      sectionId: z.uuid().nullable().optional(),
      rollNumber: optionalText(20),
      admissionDate: requiredDate.optional(),
    })
    .refine((value) => !value.rollNumber || value.sectionId, {
      message: "Select a section before giving a roll number",
      path: ["rollNumber"],
    }),
} as const;

export {
  admissionParamsSchema,
  createAdmissionSchema,
  enrollSchema,
  listAdmissionsSchema,
  rejectSchema,
  reviewSchema,
  updateAdmissionSchema,
};

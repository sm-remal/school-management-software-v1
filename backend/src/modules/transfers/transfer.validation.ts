import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const reason = z.string().trim().min(3).max(500);
const conduct = z.string().trim().max(100).default("Good");
const waiver = z.string().trim().max(500).nullable().default(null);

const branchParams = z.object({ branchId: z.uuid() });
const transferParams = z.object({ branchId: z.uuid(), transferId: z.uuid() });
const certificateParams = z.object({ branchId: z.uuid(), issueId: z.uuid() });

const checkSchema = { params: z.object({ branchId: z.uuid(), studentId: z.uuid() }) } as const;

const leavingSchema = {
  params: branchParams,
  body: z.object({
    studentId: z.uuid(),
    leavingDate: isoDate,
    reason,
    conduct,
    duesWaiverReason: waiver,
  }),
} as const;

const listSchema = {
  params: branchParams,
  query: z.object({ direction: z.enum(["out", "in"]).default("out") }),
} as const;

const requestSchema = {
  params: branchParams,
  body: z.object({ studentId: z.uuid(), toBranchId: z.uuid(), effectiveDate: isoDate, reason }),
} as const;

const approveSchema = {
  params: transferParams,
  body: z.object({ conduct, duesWaiverReason: waiver }),
} as const;

const reasonSchema = { params: transferParams, body: z.object({ reason }) } as const;

const acceptSchema = {
  params: transferParams,
  body: z.object({
    academicYearId: z.uuid(),
    classId: z.uuid(),
    sectionId: z.uuid().nullable().default(null),
    rollNumber: z.string().trim().max(20).nullable().default(null),
  }),
} as const;

const certificatesSchema = { params: branchParams } as const;
const certificateSchema = { params: certificateParams } as const;
const cancelCertificateSchema = { params: certificateParams, body: z.object({ reason }) } as const;

export {
  acceptSchema,
  approveSchema,
  cancelCertificateSchema,
  certificateSchema,
  certificatesSchema,
  checkSchema,
  leavingSchema,
  listSchema,
  reasonSchema,
  requestSchema,
};

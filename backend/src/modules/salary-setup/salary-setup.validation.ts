import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD format");
const calculation = z.enum(["FIXED", "PERCENT_OF_BASIC"]);
const status = z.enum(["ACTIVE", "INACTIVE"]);
const name = z.string().trim().min(1).max(100);
const description = z.string().trim().max(500).nullable();
const displayOrder = z.number().int().min(0).max(999);
// Taka (or percent) with up to two decimals. A percent is also checked
// against 100 by the service, which knows the component.
const value = z
  .number()
  .min(0)
  .max(1_000_000)
  .refine((entry) => Math.abs(entry * 100 - Math.round(entry * 100)) < 1e-6, {
    message: "Use at most two decimals",
  });

const nothingToChange = {
  message: "Nothing to change",
} as const;
const hasChange = (body: Record<string, unknown>) =>
  Object.values(body).some((entry) => entry !== undefined);

const componentParams = z.object({ componentId: z.uuid() });
const payScaleParams = z.object({ structureId: z.uuid() });

const createComponentSchema = {
  body: z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_]{2,20}$/, "Use 2–20 letters, digits or underscores"),
    name,
    isAddition: z.boolean(),
    isProvidentFund: z.boolean().default(false),
    calculation: calculation.default("FIXED"),
    displayOrder: displayOrder.default(0),
  }),
} as const;

const updateComponentSchema = {
  params: componentParams,
  body: z
    .object({
      name: name.optional(),
      isAddition: z.boolean().optional(),
      isProvidentFund: z.boolean().optional(),
      calculation: calculation.optional(),
      displayOrder: displayOrder.optional(),
      status: status.optional(),
    })
    .refine(hasChange, nothingToChange),
} as const;

const componentParamsSchema = { params: componentParams } as const;

const createPayScaleSchema = {
  body: z.object({ name, description: description.default(null) }),
} as const;

const updatePayScaleSchema = {
  params: payScaleParams,
  body: z
    .object({
      name: name.optional(),
      description: description.optional(),
      status: status.optional(),
    })
    .refine(hasChange, nothingToChange),
} as const;

const payScaleParamsSchema = { params: payScaleParams } as const;

const payScaleDetailSchema = {
  params: payScaleParams,
  query: z.object({ date: isoDate.optional() }),
} as const;

const setValuesSchema = {
  params: payScaleParams,
  body: z.object({
    effectiveFrom: isoDate,
    values: z
      .array(z.object({ componentId: z.uuid(), value }))
      .min(1)
      .max(200),
  }),
} as const;

const valueParamsSchema = { params: z.object({ valueId: z.uuid() }) } as const;

export {
  componentParamsSchema,
  createComponentSchema,
  createPayScaleSchema,
  payScaleDetailSchema,
  payScaleParamsSchema,
  setValuesSchema,
  updateComponentSchema,
  updatePayScaleSchema,
  valueParamsSchema,
};

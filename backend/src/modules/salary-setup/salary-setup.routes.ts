import { type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  createPayScale,
  createSalaryComponent,
  deletePayScale,
  deleteSalaryComponent,
  deleteSalaryValue,
  getPayScale,
  listPayScales,
  listSalaryComponents,
  setPayScaleValues,
  updatePayScale,
  updateSalaryComponent,
} from "./salary-setup.controller";
import {
  componentParamsSchema,
  createComponentSchema,
  createPayScaleSchema,
  payScaleDetailSchema,
  payScaleParamsSchema,
  setValuesSchema,
  updateComponentSchema,
  updatePayScaleSchema,
  valueParamsSchema,
} from "./salary-setup.validation";

// Payroll, step 1 (Phase 10.1). See docs/PAYROLL.md. Salary components and
// pay scales are organization-wide: anyone with payroll.read can read them,
// and changing them needs organization-wide branch access.

type SalaryPermission = "payroll.read" | "payroll.create" | "payroll.update" | "payroll.deactivate";

const router = Router();
const read: RequestHandler[] = [authenticate, authorize("payroll.read")];
const globalGuard = (permission: SalaryPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireGlobalBranchScope(permission),
];

router.get("/components", ...read, listSalaryComponents);
router.post(
  "/components",
  ...globalGuard("payroll.create"),
  validateRequest(createComponentSchema),
  createSalaryComponent,
);
router.patch(
  "/components/:componentId",
  ...globalGuard("payroll.update"),
  validateRequest(updateComponentSchema),
  updateSalaryComponent,
);
router.delete(
  "/components/:componentId",
  ...globalGuard("payroll.deactivate"),
  validateRequest(componentParamsSchema),
  deleteSalaryComponent,
);

router.get("/pay-scales", ...read, listPayScales);
router.post(
  "/pay-scales",
  ...globalGuard("payroll.create"),
  validateRequest(createPayScaleSchema),
  createPayScale,
);
router.get("/pay-scales/:structureId", ...read, validateRequest(payScaleDetailSchema), getPayScale);
router.patch(
  "/pay-scales/:structureId",
  ...globalGuard("payroll.update"),
  validateRequest(updatePayScaleSchema),
  updatePayScale,
);
router.delete(
  "/pay-scales/:structureId",
  ...globalGuard("payroll.deactivate"),
  validateRequest(payScaleParamsSchema),
  deletePayScale,
);
router.put(
  "/pay-scales/:structureId/values",
  ...globalGuard("payroll.update"),
  validateRequest(setValuesSchema),
  setPayScaleValues,
);
router.delete(
  "/values/:valueId",
  ...globalGuard("payroll.deactivate"),
  validateRequest(valueParamsSchema),
  deleteSalaryValue,
);

export default router;

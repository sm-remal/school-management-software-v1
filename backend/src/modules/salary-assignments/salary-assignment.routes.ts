import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  assignSalary,
  assignSalaryToMany,
  deleteSalaryAssignment,
  getEmployeeSalary,
  getSalaryOverview,
  previewSalaryAssignment,
} from "./salary-assignment.controller";
import {
  assignManySchema,
  assignmentParamsSchema,
  assignSchema,
  employeeSalarySchema,
  overviewSchema,
} from "./salary-assignment.validation";

// Payroll, step 2 (Phase 10.2). See docs/PAYROLL.md. Employees belong to a
// branch: reading needs payroll.read and changing needs payroll.update, both
// for that branch, so a branch admin can be given their own branch.

type AssignmentPermission = "payroll.read" | "payroll.update";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: AssignmentPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";

router.get(base, ...guard("payroll.read"), validateRequest(overviewSchema), getSalaryOverview);
router.post(
  `${base}/bulk`,
  ...guard("payroll.update"),
  validateRequest(assignManySchema),
  assignSalaryToMany,
);
router.get(
  `${base}/employees/:employeeId`,
  ...guard("payroll.read"),
  validateRequest(employeeSalarySchema),
  getEmployeeSalary,
);
router.post(
  `${base}/employees/:employeeId/preview`,
  ...guard("payroll.read"),
  validateRequest(assignSchema),
  previewSalaryAssignment,
);
router.post(
  `${base}/employees/:employeeId`,
  ...guard("payroll.update"),
  validateRequest(assignSchema),
  assignSalary,
);
router.delete(
  `${base}/assignments/:assignmentId`,
  ...guard("payroll.update"),
  validateRequest(assignmentParamsSchema),
  deleteSalaryAssignment,
);

export default router;

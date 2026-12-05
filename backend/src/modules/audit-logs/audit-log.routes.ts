import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { createBranchScopeMiddleware } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  auditLogOptions,
  employeeHistory,
  exportAuditLogs,
  listAuditLogs,
  studentHistory,
} from "./audit-log.controller";
import {
  employeeHistorySchema,
  exportAuditLogsSchema,
  listAuditLogsSchema,
  studentHistorySchema,
} from "./audit-log.validation";

// Audit log viewer, read only (docs/AUDIT_LOG.md). audit-logs.read for the
// branches in the reader's scope; rows with no branch need an
// organization-wide grant.

const router = Router();
const guard = [
  authenticate,
  authorize("audit-logs.read"),
  createBranchScopeMiddleware("audit-logs.read"),
];

router.get("/", ...guard, validateRequest(listAuditLogsSchema), listAuditLogs);
router.get("/options", ...guard, auditLogOptions);
router.get("/export", ...guard, validateRequest(exportAuditLogsSchema), exportAuditLogs);
// History tabs: also need the record's own read permission for its branch.
router.get(
  "/students/:studentId/history",
  ...guard,
  authorize("students.read"),
  validateRequest(studentHistorySchema),
  studentHistory,
);
router.get(
  "/employees/:employeeId/history",
  ...guard,
  authorize("employees.read"),
  validateRequest(employeeHistorySchema),
  employeeHistory,
);

export default router;

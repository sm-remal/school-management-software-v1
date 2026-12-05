import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  cancelRequest,
  createRequest,
  listRequests,
  listSectionStudents,
  listSections,
  previewDays,
  reviewRequest,
  searchStudents,
} from "./student-leave.controller";
import {
  createSchema,
  decisionSchema,
  listSchema,
  previewSchema,
  searchSchema,
  sectionStudentsSchema,
  sectionsSchema,
} from "./student-leave.validation";

const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

const router = Router();

router.get(
  "/branches/:branchId/requests",
  authenticate,
  authorize("student-leave.read"),
  requireBranchAccess("student-leave.read", branch),
  validateRequest(listSchema),
  listRequests,
);
// Student picker for the application form (name or student number).
router.get(
  "/branches/:branchId/students",
  authenticate,
  authorize("student-leave.create"),
  requireBranchAccess("student-leave.create", branch),
  validateRequest(searchSchema),
  searchStudents,
);
// Class → section → student picker (roll order).
router.get(
  "/branches/:branchId/sections",
  authenticate,
  authorize("student-leave.create"),
  requireBranchAccess("student-leave.create", branch),
  validateRequest(sectionsSchema),
  listSections,
);
router.get(
  "/branches/:branchId/sections/:sectionId/students",
  authenticate,
  authorize("student-leave.create"),
  requireBranchAccess("student-leave.create", branch),
  validateRequest(sectionStudentsSchema),
  listSectionStudents,
);
router.get(
  "/branches/:branchId/preview",
  authenticate,
  authorize("student-leave.read"),
  requireBranchAccess("student-leave.read", branch),
  validateRequest(previewSchema),
  previewDays,
);
router.post(
  "/branches/:branchId/requests",
  authenticate,
  authorize("student-leave.create"),
  requireBranchAccess("student-leave.create", branch),
  validateRequest(createSchema),
  createRequest,
);
for (const [path, decision] of [
  ["approve", "APPROVED"],
  ["reject", "REJECTED"],
] as const) {
  router.post(
    `/branches/:branchId/requests/:requestId/${path}`,
    authenticate,
    authorize("student-leave.approve"),
    requireBranchAccess("student-leave.approve", branch),
    validateRequest(decisionSchema),
    reviewRequest(decision),
  );
}
// Pending: student-leave.create is enough. Approved: also needs approve (service).
router.post(
  "/branches/:branchId/requests/:requestId/cancel",
  authenticate,
  authorize("student-leave.create"),
  requireBranchAccess("student-leave.create", branch),
  validateRequest(decisionSchema),
  cancelRequest,
);

export default router;

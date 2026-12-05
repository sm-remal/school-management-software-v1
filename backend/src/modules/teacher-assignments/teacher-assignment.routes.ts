import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, remove, teachers } from "./teacher-assignment.controller";
import {
  createTeacherAssignmentSchema,
  listTeacherAssignmentsSchema,
  listTeachersSchema,
  teacherAssignmentParamsSchema,
} from "./teacher-assignment.validation";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listTeacherAssignmentsSchema),
  list,
);
// Active teachers for assignment dropdowns. Exposed under academic-setup so
// users who assign teachers do not also need full employees.read access.
router.get(
  "/branches/:branchId/teachers",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listTeachersSchema),
  teachers,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createTeacherAssignmentSchema),
  create,
);
router.delete(
  "/branches/:branchId/:assignmentId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(teacherAssignmentParamsSchema),
  remove,
);

export default router;

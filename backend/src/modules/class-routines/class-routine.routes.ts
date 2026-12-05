import { type Request, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  assignSubstitute,
  availableTeachers,
  create,
  list,
  remove,
  removeSubstitute,
  substituteDay,
  update,
  workingDays,
} from "./class-routine.controller";
import {
  assignSubstituteSchema,
  availableTeachersSchema,
  classRoutineParamsSchema,
  createClassRoutineSchema,
  listClassRoutinesSchema,
  substituteDaySchema,
  substituteParamsSchema,
  updateClassRoutineSchema,
} from "./class-routine.validation";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;

// Days shown in the routine grid (the weekly holiday is left out).
router.get("/working-days", authenticate, authorize("academic-setup.read"), workingDays);

// Substitutes (one-day cover). Viewing needs academic-setup.read; assigning or
// removing needs academic-setup.update, like editing the routine.
router.get(
  "/branches/:branchId/substitutes",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(substituteDaySchema),
  substituteDay,
);
router.get(
  "/branches/:branchId/substitutes/teachers",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(availableTeachersSchema),
  availableTeachers,
);
router.post(
  "/branches/:branchId/substitutes",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(assignSubstituteSchema),
  assignSubstitute,
);
router.delete(
  "/branches/:branchId/substitutes/:substituteId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(substituteParamsSchema),
  removeSubstitute,
);
router.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", branch),
  validateRequest(listClassRoutinesSchema),
  list,
);
router.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", branch),
  validateRequest(createClassRoutineSchema),
  create,
);
router.patch(
  "/branches/:branchId/:routineId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(updateClassRoutineSchema),
  update,
);
router.delete(
  "/branches/:branchId/:routineId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", branch),
  validateRequest(classRoutineParamsSchema),
  remove,
);

export default router;

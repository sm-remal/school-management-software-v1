import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  getSectionSubjects,
  getStudentSubjectOptions,
  saveSectionSubjects,
} from "./student-subject.controller";
import { optionsSchema, saveSectionSchema, sectionSchema } from "./student-subject.validation";

// Student subject choice (optional and 4th subjects). Part of the student
// record, so it uses the students permissions. See docs/STUDENT_SUBJECTS.md.

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: "students.read" | "students.update"): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

router.get(
  "/branches/:branchId/options",
  ...guard("students.read"),
  validateRequest(optionsSchema),
  getStudentSubjectOptions,
);
router.get(
  "/branches/:branchId/sections/:sectionId",
  ...guard("students.read"),
  validateRequest(sectionSchema),
  getSectionSubjects,
);
router.put(
  "/branches/:branchId/sections/:sectionId",
  ...guard("students.update"),
  validateRequest(saveSectionSchema),
  saveSectionSubjects,
);

export default router;

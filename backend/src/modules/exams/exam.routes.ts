import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess, requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  addAllExamSubjects,
  addExamSubject,
  changeExamStatus,
  createExams,
  createExamType,
  createGradingScale,
  createSemester,
  createStandardSemesters,
  deleteExam,
  deleteGradingScale,
  deleteSemester,
  getExam,
  listExamSubjects,
  listExams,
  listExamTypes,
  listGradingScales,
  listSemesters,
  removeExamSubject,
  updateExam,
  updateExamSubject,
  updateExamType,
  updateGradingScale,
  updateSemester,
} from "./exam.controller";
import {
  addAllExamSubjectsSchema,
  addExamSubjectSchema,
  createExamSchema,
  createExamTypeSchema,
  createGradingScaleSchema,
  createSemesterSchema,
  examParamsSchema,
  examStatusSchema,
  examSubjectParamsSchema,
  gradingScaleParamsSchema,
  listExamSubjectsSchema,
  listExamsSchema,
  listExamTypesSchema,
  listSemestersSchema,
  semesterParamsSchema,
  standardSemestersSchema,
  updateExamSchema,
  updateExamSubjectSchema,
  updateExamTypeSchema,
  updateGradingScaleSchema,
  updateSemesterSchema,
} from "./exam.validation";

// Exam setup (Phase 7.1). See docs/EXAMS.md.

type ExamPermission = "exams.read" | "exams.create" | "exams.update" | "exams.deactivate";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: ExamPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

// Semesters
router.get(
  "/branches/:branchId/semesters",
  ...guard("exams.read"),
  validateRequest(listSemestersSchema),
  listSemesters,
);
router.post(
  "/branches/:branchId/semesters",
  ...guard("exams.create"),
  validateRequest(createSemesterSchema),
  createSemester,
);
router.post(
  "/branches/:branchId/semesters/standard",
  ...guard("exams.create"),
  validateRequest(standardSemestersSchema),
  createStandardSemesters,
);
router.patch(
  "/branches/:branchId/semesters/:semesterId",
  ...guard("exams.update"),
  validateRequest(updateSemesterSchema),
  updateSemester,
);
router.delete(
  "/branches/:branchId/semesters/:semesterId",
  ...guard("exams.deactivate"),
  validateRequest(semesterParamsSchema),
  deleteSemester,
);

// Exam types
router.get(
  "/branches/:branchId/types",
  ...guard("exams.read"),
  validateRequest(listExamTypesSchema),
  listExamTypes,
);
router.post(
  "/branches/:branchId/types",
  ...guard("exams.create"),
  validateRequest(createExamTypeSchema),
  createExamType,
);
router.patch(
  "/branches/:branchId/types/:examTypeId",
  ...guard("exams.update"),
  validateRequest(updateExamTypeSchema),
  updateExamType,
);

// Exams
router.get(
  "/branches/:branchId",
  ...guard("exams.read"),
  validateRequest(listExamsSchema),
  listExams,
);
router.post(
  "/branches/:branchId",
  ...guard("exams.create"),
  validateRequest(createExamSchema),
  createExams,
);
router.get(
  "/branches/:branchId/:examId",
  ...guard("exams.read"),
  validateRequest(examParamsSchema),
  getExam,
);
router.patch(
  "/branches/:branchId/:examId",
  ...guard("exams.update"),
  validateRequest(updateExamSchema),
  updateExam,
);
router.post(
  "/branches/:branchId/:examId/status",
  ...guard("exams.update"),
  validateRequest(examStatusSchema),
  changeExamStatus,
);
router.delete(
  "/branches/:branchId/:examId",
  ...guard("exams.deactivate"),
  validateRequest(examParamsSchema),
  deleteExam,
);

// Exam subjects and schedule (7.2). Changing them is part of editing the exam.
router.get(
  "/branches/:branchId/:examId/subjects",
  ...guard("exams.read"),
  validateRequest(listExamSubjectsSchema),
  listExamSubjects,
);
router.post(
  "/branches/:branchId/:examId/subjects",
  ...guard("exams.update"),
  validateRequest(addExamSubjectSchema),
  addExamSubject,
);
router.post(
  "/branches/:branchId/:examId/subjects/all",
  ...guard("exams.update"),
  validateRequest(addAllExamSubjectsSchema),
  addAllExamSubjects,
);
router.patch(
  "/branches/:branchId/:examId/subjects/:examSubjectId",
  ...guard("exams.update"),
  validateRequest(updateExamSubjectSchema),
  updateExamSubject,
);
router.delete(
  "/branches/:branchId/:examId/subjects/:examSubjectId",
  ...guard("exams.update"),
  validateRequest(examSubjectParamsSchema),
  removeExamSubject,
);

// Grading scales (7.5). They are organization-wide: anyone who can read
// exams can read them, and changing them needs organization-wide access.
const globalGuard = (permission: ExamPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireGlobalBranchScope(permission),
];
router.get("/grading-scales", authenticate, authorize("exams.read"), listGradingScales);
router.post(
  "/grading-scales",
  ...globalGuard("exams.create"),
  validateRequest(createGradingScaleSchema),
  createGradingScale,
);
router.patch(
  "/grading-scales/:scaleId",
  ...globalGuard("exams.update"),
  validateRequest(updateGradingScaleSchema),
  updateGradingScale,
);
router.delete(
  "/grading-scales/:scaleId",
  ...globalGuard("exams.deactivate"),
  validateRequest(gradingScaleParamsSchema),
  deleteGradingScale,
);

export default router;

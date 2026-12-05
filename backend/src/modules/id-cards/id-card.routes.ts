import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  listEmployeeCards,
  listStudentCards,
  printEmployeeCards,
  printStudentCards,
  replaceCard,
} from "./id-card.controller";
import {
  listEmployeesSchema,
  listStudentsSchema,
  printEmployeesSchema,
  printStudentsSchema,
  replaceSchema,
} from "./id-card.validation";

// Student and staff ID cards. See docs/ID_CARDS.md. Student cards need
// students.read / students.update, staff cards employees.read /
// employees.update, each for the branch in the path.

type CardPermission = "students.read" | "students.update" | "employees.read" | "employees.update";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: CardPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";

router.get(
  `${base}/students`,
  ...guard("students.read"),
  validateRequest(listStudentsSchema),
  listStudentCards,
);
router.post(
  `${base}/students/print`,
  ...guard("students.update"),
  validateRequest(printStudentsSchema),
  printStudentCards,
);
router.post(
  `${base}/students/cards/:cardId/replace`,
  ...guard("students.update"),
  validateRequest(replaceSchema),
  replaceCard("STUDENT"),
);
router.get(
  `${base}/employees`,
  ...guard("employees.read"),
  validateRequest(listEmployeesSchema),
  listEmployeeCards,
);
router.post(
  `${base}/employees/print`,
  ...guard("employees.update"),
  validateRequest(printEmployeesSchema),
  printEmployeeCards,
);
router.post(
  `${base}/employees/cards/:cardId/replace`,
  ...guard("employees.update"),
  validateRequest(replaceSchema),
  replaceCard("EMPLOYEE"),
);

export default router;

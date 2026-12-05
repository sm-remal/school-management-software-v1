import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  cancelCertificate,
  checkCertificateStudent,
  issueCertificate,
  listCertificates,
  printCertificate,
} from "./certificate.controller";
import {
  cancelSchema,
  certificateSchema,
  checkSchema,
  issueSchema,
  listSchema,
} from "./certificate.validation";

// Testimonial and studentship certificates. See docs/CERTIFICATES.md. Reading
// needs students.read, issuing and printing students.update, and cancelling
// students.approve, each for the branch in the path.

type StudentPermission = "students.read" | "students.update" | "students.approve";

const router = Router();
const branch = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const guard = (permission: StudentPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, branch),
];

const base = "/branches/:branchId";
const certificate = `${base}/certificates/:issueId`;

router.get(
  `${base}/students/:studentId`,
  ...guard("students.read"),
  validateRequest(checkSchema),
  checkCertificateStudent,
);
router.get(
  `${base}/certificates`,
  ...guard("students.read"),
  validateRequest(listSchema),
  listCertificates,
);
router.post(
  `${base}/certificates`,
  ...guard("students.update"),
  validateRequest(issueSchema),
  issueCertificate,
);
router.post(
  `${certificate}/print`,
  ...guard("students.update"),
  validateRequest(certificateSchema),
  printCertificate,
);
router.post(
  `${certificate}/cancel`,
  ...guard("students.approve"),
  validateRequest(cancelSchema),
  cancelCertificate,
);

export default router;

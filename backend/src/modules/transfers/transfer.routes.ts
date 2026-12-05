import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  acceptTransfer,
  approveTransfer,
  cancelCertificate,
  cancelTransfer,
  checkTransferStudent,
  issueLeavingTc,
  listCertificates,
  listTransfers,
  printCertificate,
  rejectTransfer,
  requestTransfer,
} from "./transfer.controller";
import {
  acceptSchema,
  approveSchema,
  cancelCertificateSchema,
  certificateSchema,
  certificatesSchema,
  checkSchema,
  leavingSchema,
  listSchema,
  reasonSchema,
  requestSchema,
} from "./transfer.validation";

// Transfers and TCs (client decision 30). See docs/TRANSFERS.md. Every route
// acts for the branch in the path: the old branch for leaving TCs, requests,
// approvals and cancellations; the new branch to accept or reject. Reading
// needs students.read, requesting and printing students.update, and issuing,
// approving, accepting, rejecting and cancelling students.approve.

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
const transfer = `${base}/transfers/:transferId`;
const certificate = `${base}/certificates/:issueId`;

router.get(
  `${base}/students/:studentId`,
  ...guard("students.read"),
  validateRequest(checkSchema),
  checkTransferStudent,
);
router.post(
  `${base}/leaving`,
  ...guard("students.approve"),
  validateRequest(leavingSchema),
  issueLeavingTc,
);
router.get(
  `${base}/transfers`,
  ...guard("students.read"),
  validateRequest(listSchema),
  listTransfers,
);
router.post(
  `${base}/transfers`,
  ...guard("students.update"),
  validateRequest(requestSchema),
  requestTransfer,
);
router.post(
  `${transfer}/approve`,
  ...guard("students.approve"),
  validateRequest(approveSchema),
  approveTransfer,
);
router.post(
  `${transfer}/cancel`,
  ...guard("students.approve"),
  validateRequest(reasonSchema),
  cancelTransfer,
);
router.post(
  `${transfer}/reject`,
  ...guard("students.approve"),
  validateRequest(reasonSchema),
  rejectTransfer,
);
router.post(
  `${transfer}/accept`,
  ...guard("students.approve"),
  validateRequest(acceptSchema),
  acceptTransfer,
);
router.get(
  `${base}/certificates`,
  ...guard("students.read"),
  validateRequest(certificatesSchema),
  listCertificates,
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
  validateRequest(cancelCertificateSchema),
  cancelCertificate,
);

export default router;

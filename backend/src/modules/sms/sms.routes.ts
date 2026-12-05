import { type Request, type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireBranchAccess, requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import {
  cancelCampaign,
  cancelMessage,
  getStatus,
  listCampaigns,
  listMessages,
  listTemplates,
  previewBulk,
  retryMessage,
  sendBulk,
  sendDuesReminders,
  sendTest,
  updateTemplate,
} from "./sms.controller";
import {
  branchSchema,
  bulkPreviewSchema,
  bulkSendSchema,
  campaignSchema,
  duesRemindersSchema,
  listSchema,
  messageSchema,
  templateSchema,
  testSchema,
} from "./sms.validation";

// SMS step 12a. See docs/SMS.md.
// - communication.read: templates, status and the branch's SMS log.
// - communication.create: a test SMS, dues reminders (with fees.read), and
//   retrying or cancelling messages.
// - communication.update: templates and their on/off switch. Templates are
//   the same for every branch, so this needs access to all branches.

type SmsPermission = "communication.read" | "communication.create" | "communication.update";

const readBranchId = (request: Request) =>
  typeof request.params.branchId === "string" ? request.params.branchId : undefined;
const branchGuard = (permission: SmsPermission): RequestHandler[] => [
  authenticate,
  authorize(permission),
  requireBranchAccess(permission, readBranchId),
];

const router = Router();

router.get("/templates", authenticate, authorize("communication.read"), listTemplates);
router.patch(
  "/templates/:event",
  authenticate,
  authorize("communication.update"),
  requireGlobalBranchScope("communication.update"),
  validateRequest(templateSchema),
  updateTemplate,
);
router.get(
  "/branches/:branchId/status",
  ...branchGuard("communication.read"),
  validateRequest(branchSchema),
  getStatus,
);
router.get(
  "/branches/:branchId/messages",
  ...branchGuard("communication.read"),
  validateRequest(listSchema),
  listMessages,
);
router.post(
  "/branches/:branchId/test",
  ...branchGuard("communication.create"),
  validateRequest(testSchema),
  sendTest,
);
router.post(
  "/branches/:branchId/messages/:messageId/retry",
  ...branchGuard("communication.create"),
  validateRequest(messageSchema),
  retryMessage,
);
router.post(
  "/branches/:branchId/messages/:messageId/cancel",
  ...branchGuard("communication.create"),
  validateRequest(messageSchema),
  cancelMessage,
);
// Dues reminders read the fee dues list too, so they also need fees.read.
router.post(
  "/branches/:branchId/dues-reminders",
  ...branchGuard("communication.create"),
  authorize("fees.read"),
  requireBranchAccess("fees.read", readBranchId),
  validateRequest(duesRemindersSchema),
  sendDuesReminders,
);
// Bulk SMS (step 12c).
router.get(
  "/branches/:branchId/bulk",
  ...branchGuard("communication.read"),
  validateRequest(branchSchema),
  listCampaigns,
);
router.post(
  "/branches/:branchId/bulk/preview",
  ...branchGuard("communication.create"),
  validateRequest(bulkPreviewSchema),
  previewBulk,
);
router.post(
  "/branches/:branchId/bulk",
  ...branchGuard("communication.create"),
  validateRequest(bulkSendSchema),
  sendBulk,
);
router.post(
  "/branches/:branchId/bulk/:campaignId/cancel",
  ...branchGuard("communication.create"),
  validateRequest(campaignSchema),
  cancelCampaign,
);

export default router;

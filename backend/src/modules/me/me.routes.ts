import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { validateRequest } from "../../middlewares/validate-request";
import {
  applyForLeave,
  myEmployee,
  myLeave,
  myRoutine,
  previewMyLeave,
  withdrawMyLeave,
} from "./me.controller";
import { applySchema, leaveOverviewSchema, previewSchema, withdrawSchema } from "./me.validation";

// Staff self-service (docs/MY_WORK.md). Sign-in only: the service limits every
// call to the employee linked to the signed-in user.

const router = Router();

router.get("/employee", authenticate, myEmployee);
router.get("/leave", authenticate, validateRequest(leaveOverviewSchema), myLeave);
router.get("/leave/preview", authenticate, validateRequest(previewSchema), previewMyLeave);
router.post("/leave", authenticate, validateRequest(applySchema), applyForLeave);
router.post(
  "/leave/:requestId/withdraw",
  authenticate,
  validateRequest(withdrawSchema),
  withdrawMyLeave,
);
router.get("/routine", authenticate, myRoutine);

export default router;

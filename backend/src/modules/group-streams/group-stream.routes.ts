import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, status, update } from "./group-stream.controller";
import {
  createGroupStreamSchema,
  groupStreamParamsSchema,
  listGroupStreamsSchema,
  updateGroupStreamSchema,
} from "./group-stream.validation";
const router = Router();

router.get(
  "/",
  authenticate,
  authorize("academic-setup.read"),
  requireGlobalBranchScope("academic-setup.read"),
  validateRequest(listGroupStreamsSchema),
  list,
);
router.post(
  "/",
  authenticate,
  authorize("academic-setup.create"),
  requireGlobalBranchScope("academic-setup.create"),
  validateRequest(createGroupStreamSchema),
  create,
);
router.patch(
  "/:groupStreamId",
  authenticate,
  authorize("academic-setup.update"),
  requireGlobalBranchScope("academic-setup.update"),
  validateRequest(updateGroupStreamSchema),
  update,
);
router.post(
  "/:groupStreamId/activate",
  authenticate,
  authorize("academic-setup.update"),
  requireGlobalBranchScope("academic-setup.update"),
  validateRequest(groupStreamParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/:groupStreamId/deactivate",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireGlobalBranchScope("academic-setup.deactivate"),
  validateRequest(groupStreamParamsSchema),
  status("INACTIVE"),
);
export default router;

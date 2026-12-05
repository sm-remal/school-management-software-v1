import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireGlobalBranchScope } from "../../middlewares/branch-access";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, status, update } from "./medium.controller";
import {
  createMediumSchema,
  listMediumsSchema,
  mediumParamsSchema,
  updateMediumSchema,
} from "./medium.validation";
const router = Router();
router.get(
  "/",
  authenticate,
  authorize("academic-setup.read"),
  requireGlobalBranchScope("academic-setup.read"),
  validateRequest(listMediumsSchema),
  list,
);
router.post(
  "/",
  authenticate,
  authorize("academic-setup.create"),
  requireGlobalBranchScope("academic-setup.create"),
  validateRequest(createMediumSchema),
  create,
);
router.patch(
  "/:mediumId",
  authenticate,
  authorize("academic-setup.update"),
  requireGlobalBranchScope("academic-setup.update"),
  validateRequest(updateMediumSchema),
  update,
);
router.post(
  "/:mediumId/activate",
  authenticate,
  authorize("academic-setup.update"),
  requireGlobalBranchScope("academic-setup.update"),
  validateRequest(mediumParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/:mediumId/deactivate",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireGlobalBranchScope("academic-setup.deactivate"),
  validateRequest(mediumParamsSchema),
  status("INACTIVE"),
);
export default router;

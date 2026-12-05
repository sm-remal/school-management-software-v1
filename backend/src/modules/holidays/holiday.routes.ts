import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validate-request";
import { check, create, list, status, update } from "./holiday.controller";
import {
  checkSchema,
  createSchema,
  listSchema,
  paramsSchema,
  updateSchema,
} from "./holiday.validation";

// The calendar is organization-wide: reading needs calendar.read in any scope;
// changes additionally need an organization-wide grant (checked in the service).
const router = Router();
router.get("/", authenticate, authorize("calendar.read"), validateRequest(listSchema), list);
router.get("/check", authenticate, authorize("calendar.read"), validateRequest(checkSchema), check);
router.post("/", authenticate, authorize("calendar.create"), validateRequest(createSchema), create);
router.patch(
  "/:holidayId",
  authenticate,
  authorize("calendar.update"),
  validateRequest(updateSchema),
  update,
);
router.post(
  "/:holidayId/activate",
  authenticate,
  authorize("calendar.update"),
  validateRequest(paramsSchema),
  status("ACTIVE"),
);
router.post(
  "/:holidayId/deactivate",
  authenticate,
  authorize("calendar.deactivate"),
  validateRequest(paramsSchema),
  status("INACTIVE"),
);

export default router;

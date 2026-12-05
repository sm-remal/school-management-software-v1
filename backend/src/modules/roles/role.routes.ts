import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validate-request";
import { create, list, permissions, remove, update } from "./role.controller";
import { createRoleSchema, roleParamsSchema, updateRoleSchema } from "./role.validation";

// Roles are organization-wide. The route permission is the first gate; the
// service additionally requires an organization-wide grant to change roles.
const router = Router();
router.get("/", authenticate, authorize("roles-permissions.read"), list);
router.get("/permissions", authenticate, authorize("roles-permissions.read"), permissions);
router.post(
  "/",
  authenticate,
  authorize("roles-permissions.create"),
  validateRequest(createRoleSchema),
  create,
);
router.patch(
  "/:roleId",
  authenticate,
  authorize("roles-permissions.update"),
  validateRequest(updateRoleSchema),
  update,
);
router.delete(
  "/:roleId",
  authenticate,
  authorize("roles-permissions.update"),
  validateRequest(roleParamsSchema),
  remove,
);

export default router;

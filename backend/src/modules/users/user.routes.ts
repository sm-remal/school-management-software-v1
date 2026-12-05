import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validate-request";
import {
  create,
  detail,
  grantRole,
  linkableEmployees,
  linkEmployee,
  list,
  resetPassword,
  revokeRole,
  roles,
  setBranches,
  status,
  update,
} from "./user.controller";
import {
  createUserSchema,
  grantParamsSchema,
  grantRoleSchema,
  linkableEmployeesSchema,
  linkEmployeeSchema,
  listUsersSchema,
  setBranchesSchema,
  updateUserSchema,
  userParamsSchema,
} from "./user.validation";

// Users are not owned by one branch, so these routes have no :branchId. The
// route permission is a first gate; the service then derives the actor's
// branch scope for that permission and checks every branch the target user has.
const router = Router();

router.get("/", authenticate, authorize("users.read"), validateRequest(listUsersSchema), list);
router.get("/roles", authenticate, authorize("users.read"), roles);
router.get(
  "/linkable-employees",
  authenticate,
  authorize("users.update"),
  validateRequest(linkableEmployeesSchema),
  linkableEmployees,
);
router.get(
  "/:userId",
  authenticate,
  authorize("users.read"),
  validateRequest(userParamsSchema),
  detail,
);
router.post(
  "/",
  authenticate,
  authorize("users.create"),
  validateRequest(createUserSchema),
  create,
);
router.patch(
  "/:userId",
  authenticate,
  authorize("users.update"),
  validateRequest(updateUserSchema),
  update,
);
router.post(
  "/:userId/activate",
  authenticate,
  authorize("users.update"),
  validateRequest(userParamsSchema),
  status("ACTIVE"),
);
router.post(
  "/:userId/suspend",
  authenticate,
  authorize("users.deactivate"),
  validateRequest(userParamsSchema),
  status("SUSPENDED"),
);
router.post(
  "/:userId/disable",
  authenticate,
  authorize("users.deactivate"),
  validateRequest(userParamsSchema),
  status("DISABLED"),
);
router.post(
  "/:userId/reset-password",
  authenticate,
  authorize("users.update"),
  validateRequest(userParamsSchema),
  resetPassword,
);
router.put(
  "/:userId/branches",
  authenticate,
  authorize("branches.assign"),
  validateRequest(setBranchesSchema),
  setBranches,
);
router.post(
  "/:userId/roles",
  authenticate,
  authorize("roles-permissions.assign"),
  validateRequest(grantRoleSchema),
  grantRole,
);
router.delete(
  "/:userId/roles/:grantId",
  authenticate,
  authorize("roles-permissions.revoke"),
  validateRequest(grantParamsSchema),
  revokeRole,
);
router.put(
  "/:userId/employee",
  authenticate,
  authorize("users.update"),
  validateRequest(linkEmployeeSchema),
  linkEmployee,
);

export default router;

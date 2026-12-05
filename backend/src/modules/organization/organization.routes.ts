import { type RequestHandler, Router } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { authorize } from "../../middlewares/authorize";
import { requireGlobalBranchScope } from "../../middlewares/branch-access";
import { createUploadRateLimiter } from "../../middlewares/security";
import { singleImageUpload } from "../../middlewares/uploader";
import { validateRequest } from "../../middlewares/validate-request";
import {
  getLogo,
  getOrganization,
  getPublicOrganization,
  removeLogo,
  updateOrganization,
  uploadLogo,
} from "./organization.controller";
import { updateOrganizationSchema } from "./organization.validation";

// Organization profile and logo. Any signed-in user may read them (they print
// on report cards and admit cards); changing them needs system-settings.update
// for the whole organization. See docs/ORGANIZATION.md.

const router = Router();
const canChange: RequestHandler[] = [
  authenticate,
  authorize("system-settings.update"),
  requireGlobalBranchScope("system-settings.update"),
];

// Public, for the /verify page: the name, whether there is a logo, and the
// logo itself. Nothing else about the organization is public.
router.get("/public", getPublicOrganization);
router.get("/public/logo", getLogo);
router.get("/", authenticate, getOrganization);
router.patch("/", ...canChange, validateRequest(updateOrganizationSchema), updateOrganization);
router.get("/logo", authenticate, getLogo);
router.put("/logo", ...canChange, createUploadRateLimiter(), singleImageUpload("logo"), uploadLogo);
router.delete("/logo", ...canChange, removeLogo);

export default router;

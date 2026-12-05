import { Router } from "express";
import { createVerifyRateLimiter } from "../../middlewares/security";
import { validateRequest } from "../../middlewares/validate-request";
import { verify } from "./verification.controller";
import { verifySchema } from "./verification.validation";

// Public: no sign-in. Ten lookups a minute per client. See
// docs/VERIFICATION.md.

const router = Router();

router.get("/", createVerifyRateLimiter(), validateRequest(verifySchema), verify);

export default router;

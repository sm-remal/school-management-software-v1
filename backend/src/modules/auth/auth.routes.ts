import { Router } from "express";
import { authenticateAllowingPasswordChange } from "../../middlewares/authenticate";
import {
  createAuthRateLimiter,
  createLoginRateLimiters,
  createSessionRateLimiter,
} from "../../middlewares/security";
import { validateRequest } from "../../middlewares/validate-request";
import { changePassword, login, logout, refresh, restore } from "./auth.controller";
import { changePasswordSchema, loginSchema } from "./auth.validation";

const authRouter = Router();

authRouter.post("/login", ...createLoginRateLimiters(), validateRequest(loginSchema), login);
authRouter.get("/session", restore);
authRouter.post("/refresh", createSessionRateLimiter(), refresh);
authRouter.post("/logout", createSessionRateLimiter(), logout);
// The only protected endpoint that works while a password change is required.
authRouter.post(
  "/password",
  createAuthRateLimiter(),
  authenticateAllowingPasswordChange,
  validateRequest(changePasswordSchema),
  changePassword,
);

export default authRouter;

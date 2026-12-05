import type { AuthenticatedRequestUser } from "../modules/auth/auth.interface";
import type { UserGrants } from "../middlewares/request-grants";
import type { BranchScope } from "../modules/roles-permissions/branch-access.repository";

declare global {
  namespace Express {
    interface Locals {
      authenticatedUser?: AuthenticatedRequestUser;
      branchScope?: BranchScope;
      // The request's role grants, loaded once (see middlewares/request-grants).
      userGrants?: { userId: string; promise: Promise<UserGrants> };
    }
  }
}

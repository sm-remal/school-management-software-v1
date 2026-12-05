type AuthenticatedUser = Readonly<{
  id: string;
  name: string;
  mustChangePassword: boolean;
}>;

type AssignedBranch = Readonly<{
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
}>;

type LoginCredentials = Readonly<{
  identity: string;
  password: string;
}>;

type AuthSession = Readonly<{
  user: AuthenticatedUser;
  permissionCodes: readonly string[];
  globalPermissionCodes: readonly string[];
  assignedBranches: readonly AssignedBranch[];
  accessToken: string;
  csrfToken: string;
  refreshExpiresAt: string;
}>;

type AuthStatus = "anonymous" | "authenticated" | "expired" | "restoring";

export type { AssignedBranch, AuthenticatedUser, AuthSession, AuthStatus, LoginCredentials };

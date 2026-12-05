type LoginInput = Readonly<{
  identity: string;
  password: string;
}>;

type AuthUser = Readonly<{
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  passwordHash: string | null;
  status: "ACTIVE" | "INVITED" | "SUSPENDED" | "DISABLED";
  failedLoginCount: number;
  lockedUntil: Date | null;
  mustChangePassword: boolean;
  // When the current password was set (null: when the account was created).
  passwordChangedAt?: Date | null;
  createdAt?: Date;
}>;

type AuthUserRepository = Readonly<{
  findByIdentity(identity: string): Promise<AuthUser | null>;
  recordFailedAttempt(
    userId: string,
    failedLoginCount: number,
    lockedUntil: Date | null,
  ): Promise<void>;
  recordSuccessfulLogin(userId: string, loggedInAt: Date): Promise<void>;
}>;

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

type CurrentUserAuthorizationContext = Readonly<{
  user: AuthenticatedUser;
  permissionCodes: readonly string[];
  globalPermissionCodes: readonly string[];
  assignedBranches: readonly AssignedBranch[];
}>;

type AuthenticatedRequestUser = Readonly<{
  id: string;
  name: string;
  sessionId: string;
  mustChangePassword: boolean;
}>;

type SessionUser = Readonly<{
  id: string;
  name: string;
  status: "ACTIVE" | "INVITED" | "SUSPENDED" | "DISABLED";
  mustChangePassword: boolean;
}>;

type StoredSession = Readonly<{
  id: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  familyId: string;
  familyStartedAt: Date;
  user: SessionUser;
}>;

type NewSession = Readonly<{
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
  familyId: string;
  familyStartedAt: Date;
}>;

type SessionRepository = Readonly<{
  createSession(session: NewSession): Promise<Readonly<{ id: string }>>;
  findByTokenHash(tokenHash: string): Promise<StoredSession | null>;
  findActiveSession(sessionId: string, userId: string, now: Date): Promise<SessionUser | null>;
  rotateSession(sessionId: string, session: NewSession, now: Date): Promise<string | null>;
  revokeSession(sessionId: string, now: Date): Promise<void>;
  // Revokes every still-active session of a rotation chain; returns how many.
  revokeFamily(familyId: string, now: Date): Promise<number>;
}>;

export type {
  AuthenticatedUser,
  AuthenticatedRequestUser,
  AuthUser,
  AuthUserRepository,
  AssignedBranch,
  CurrentUserAuthorizationContext,
  LoginInput,
  NewSession,
  SessionRepository,
  SessionUser,
  StoredSession,
};

"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiError } from "@/lib/shared/api-error";
import { setAccessTokenProvider } from "@/lib/client/api-client";
import { endAuthSession, refreshAuthSession, restoreAuthSession, signInWithPassword } from "./auth-api";
import type {
  AssignedBranch,
  AuthSession,
  AuthStatus,
  AuthenticatedUser,
  LoginCredentials,
} from "../types/auth.types";

type AuthContextValue = Readonly<{
  status: AuthStatus;
  user: AuthenticatedUser | null;
  permissionCodes: readonly string[];
  globalPermissionCodes: readonly string[];
  assignedBranches: readonly AssignedBranch[];
  accessToken: string | null;
  csrfToken: string | null;
  signIn(credentials: LoginCredentials): Promise<AuthenticatedUser>;
  signOut(): Promise<void>;
  // Reloads the session from the server (for example after a password change
  // clears "must change password").
  reloadSession(): Promise<void>;
}>;

type AuthProviderProps = Readonly<{
  children: ReactNode;
}>;

type AuthState = Readonly<{
  status: AuthStatus;
  session: AuthSession | null;
}>;

const initialAuthState: AuthState = { status: "restoring", session: null };
const emptyPermissionCodes: readonly string[] = [];
const emptyAssignedBranches: readonly AssignedBranch[] = [];
const sessionRestoreTimeoutMs = 10_000;

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const getAccessTokenExpiry = (accessToken: string): number | null => {
  const payloadSegment = accessToken.split(".")[1];

  if (!payloadSegment) {
    return null;
  }

  try {
    const base64 = payloadSegment.replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(window.atob(base64));

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("exp" in payload) ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }

    return payload.exp * 1_000;
  } catch {
    return null;
  }
};

const AuthProvider = ({ children }: AuthProviderProps) => {
  const queryClient = useQueryClient();
  const [authState, setAuthState] = useState<AuthState>(initialAuthState);
  const session = authState.session;

  useEffect(() => {
    setAccessTokenProvider(() => session?.accessToken ?? null);

    return () => setAccessTokenProvider(null);
  }, [session?.accessToken]);

  const clearSession = useCallback((status: Extract<AuthStatus, "anonymous" | "expired">): void => {
    queryClient.clear();
    setAuthState({ status, session: null });
  }, [queryClient]);

  const signIn = useCallback(async (credentials: LoginCredentials): Promise<AuthenticatedUser> => {
    const response = await signInWithPassword(credentials);
    setAuthState({ status: "authenticated", session: response.data });
    return response.data.user;
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    const csrfToken = session?.csrfToken;

    try {
      if (csrfToken) {
        await endAuthSession(csrfToken);
      }
    } finally {
      clearSession("anonymous");
    }
  }, [clearSession, session?.csrfToken]);

  const reloadSession = useCallback(async (): Promise<void> => {
    const csrfToken = session?.csrfToken;
    if (!csrfToken) {
      return;
    }
    const response = await refreshAuthSession(csrfToken);
    setAuthState({ status: "authenticated", session: response.data });
  }, [session?.csrfToken]);

  useEffect(() => {
    let isMounted = true;
    const abortController = new AbortController();
    const timeoutId = window.setTimeout(() => {
      abortController.abort();
    }, sessionRestoreTimeoutMs);

    void restoreAuthSession(abortController.signal)
      .then((response) => {
        if (isMounted) {
          setAuthState({ status: "authenticated", session: response.data });
        }
      })
      .catch(() => {
        if (isMounted) {
          clearSession("anonymous");
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
      });

    return () => {
      isMounted = false;
      abortController.abort();
      window.clearTimeout(timeoutId);
    };
  }, [clearSession]);

  useEffect(() => {
    if (authState.status !== "authenticated" || !session) {
      return;
    }

    const expiry = getAccessTokenExpiry(session.accessToken);
    const refreshDelay = expiry === null ? null : Math.max(0, expiry - Date.now() - 30_000);

    if (refreshDelay === null) {
      return;
    }

    // Only a rejected session (401/403) ends the session. A rate limit (429)
    // or a network blip is retried a few times before giving up, so a busy
    // office network does not log everyone out (security review 2026-11-24).
    let refreshTimer = 0;
    const attempt = (retriesLeft: number) => {
      void refreshAuthSession(session.csrfToken)
        .then((response) => {
          setAuthState({ status: "authenticated", session: response.data });
        })
        .catch((error: unknown) => {
          const rejected = error instanceof ApiError && (error.status === 401 || error.status === 403);
          if (rejected || retriesLeft === 0) {
            clearSession("expired");
            return;
          }
          refreshTimer = window.setTimeout(() => attempt(retriesLeft - 1), 5_000);
        });
    };
    refreshTimer = window.setTimeout(() => attempt(3), refreshDelay);

    return () => window.clearTimeout(refreshTimer);
  }, [authState.status, clearSession, session]);

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      status: authState.status,
      user: session?.user ?? null,
      permissionCodes: session?.permissionCodes ?? emptyPermissionCodes,
      globalPermissionCodes: session?.globalPermissionCodes ?? emptyPermissionCodes,
      assignedBranches: session?.assignedBranches ?? emptyAssignedBranches,
      accessToken: session?.accessToken ?? null,
      csrfToken: session?.csrfToken ?? null,
      signIn,
      signOut,
      reloadSession,
    }),
    [authState.status, session, signIn, signOut, reloadSession],
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
};

const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
};

export { AuthProvider, useAuth };
export type { AuthContextValue, AuthProviderProps };

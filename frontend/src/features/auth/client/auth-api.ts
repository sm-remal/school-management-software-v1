import { apiClient } from "@/lib/client/api-client";
import type { AuthSession, LoginCredentials } from "../types/auth.types";

const signInWithPassword = (credentials: LoginCredentials) =>
  apiClient.post<AuthSession, LoginCredentials>("/auth/login", credentials);

const refreshAuthSession = (csrfToken: string) =>
  apiClient.post<AuthSession, undefined>("/auth/refresh", undefined, {
    headers: { "x-csrf-token": csrfToken },
  });

const restoreAuthSession = (signal?: AbortSignal) =>
  apiClient.get<AuthSession>("/auth/session", signal ? { signal } : {});

const endAuthSession = (csrfToken: string) =>
  apiClient.post<null, undefined>("/auth/logout", undefined, {
    headers: { "x-csrf-token": csrfToken },
  });

type ChangePasswordInput = Readonly<{ currentPassword: string; newPassword: string }>;

const changeOwnPassword = (input: ChangePasswordInput, accessToken: string, csrfToken: string) =>
  apiClient.post<{ revokedSessions: number }, ChangePasswordInput>("/auth/password", input, {
    headers: { authorization: `Bearer ${accessToken}`, "x-csrf-token": csrfToken },
  });

export {
  changeOwnPassword,
  endAuthSession,
  refreshAuthSession,
  restoreAuthSession,
  signInWithPassword,
};
export type { ChangePasswordInput };

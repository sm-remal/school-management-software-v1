import { StrictMode, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/shared/api-error";
import { AuthProvider, useAuth } from "./auth-provider";
import type { AuthSession } from "../types/auth.types";

const apiMocks = vi.hoisted(() => ({
  endAuthSession: vi.fn(),
  refreshAuthSession: vi.fn(),
  restoreAuthSession: vi.fn(),
  signInWithPassword: vi.fn(),
}));

vi.mock("./auth-api", () => apiMocks);

const createAccessToken = (expiry: number): string => {
  const payload = Buffer.from(JSON.stringify({ exp: expiry })).toString("base64url");
  return `header.${payload}.signature`;
};

const TestConsumer = () => {
  const { signIn, status } = useAuth();

  return (
    <>
      <span>{status}</span>
      <button onClick={() => void signIn({ identity: "amina@example.com", password: "safe-password" })} type="button">
        Sign in
      </button>
    </>
  );
};

const renderProvider = (children: ReactNode) => {
  const queryClient = new QueryClient();

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>,
  );
};

describe("AuthProvider", () => {
  beforeEach(() => {
    apiMocks.endAuthSession.mockReset();
    apiMocks.refreshAuthSession.mockReset();
    apiMocks.restoreAuthSession.mockReset();
    apiMocks.signInWithPassword.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("restores an existing browser session on initial mount", async () => {
    const session: AuthSession = {
      user: { id: "user-1", name: "Amina", mustChangePassword: false },
      permissionCodes: ["students.view"],
      globalPermissionCodes: [],
      assignedBranches: [{ id: "branch-1", code: "MUG", name: "Mugda Campus", isDefault: true }],
      accessToken: createAccessToken((Date.now() + 60_000) / 1_000),
      csrfToken: "csrf-token",
      refreshExpiresAt: "2026-01-02T00:00:00.000Z",
    };
    apiMocks.restoreAuthSession.mockResolvedValue({ success: true, message: "Session restored", data: session });
    renderProvider(<TestConsumer />);

    expect(await screen.findByText("authenticated")).toBeInTheDocument();
    expect(apiMocks.restoreAuthSession).toHaveBeenCalledOnce();
  });

  it("settles a restored session when rendered in Strict Mode", async () => {
    const session: AuthSession = {
      user: { id: "user-1", name: "Amina", mustChangePassword: false },
      permissionCodes: [],
      globalPermissionCodes: [],
      assignedBranches: [],
      accessToken: createAccessToken((Date.now() + 60_000) / 1_000),
      csrfToken: "csrf-token",
      refreshExpiresAt: "2026-01-02T00:00:00.000Z",
    };
    apiMocks.restoreAuthSession.mockResolvedValue({ success: true, message: "Session restored", data: session });
    renderProvider(
      <StrictMode>
        <TestConsumer />
      </StrictMode>,
    );

    expect(await screen.findByText("authenticated")).toBeInTheDocument();
    expect(apiMocks.restoreAuthSession).toHaveBeenCalled();
  });

  it("stops restoring when the session request exceeds the timeout", async () => {
    vi.useFakeTimers();
    apiMocks.restoreAuthSession.mockImplementation(
      (signal?: AbortSignal) =>
        new Promise((_, reject) => {
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    renderProvider(<TestConsumer />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(screen.getByText("anonymous")).toBeInTheDocument();
  });

  it("expires the in-memory session when scheduled refresh is rejected", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const refreshExpiresAt = "2026-01-02T00:00:00.000Z";
    const session: AuthSession = {
      user: { id: "user-1", name: "Amina", mustChangePassword: false },
      permissionCodes: [],
      globalPermissionCodes: [],
      assignedBranches: [],
      accessToken: createAccessToken((Date.now() + 60_000) / 1_000),
      csrfToken: "csrf-token",
      refreshExpiresAt,
    };
    apiMocks.restoreAuthSession.mockResolvedValue({ success: true, message: "Session restored", data: session });
    apiMocks.signInWithPassword.mockResolvedValue({ success: true, message: "Signed in", data: session });
    apiMocks.refreshAuthSession.mockRejectedValue(
      new ApiError("Session expired", { status: 401, code: "UNAUTHENTICATED" }),
    );
    renderProvider(<TestConsumer />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    });
    expect(screen.getByText("authenticated")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(apiMocks.refreshAuthSession).toHaveBeenCalledWith("csrf-token");
    expect(screen.getByText("expired")).toBeInTheDocument();
  });
});

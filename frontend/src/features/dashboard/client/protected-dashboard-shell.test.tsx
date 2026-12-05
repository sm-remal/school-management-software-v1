import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProtectedDashboardShell } from "./protected-dashboard-shell";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  signOut: vi.fn(),
  useAuth: vi.fn(),
  getMyEmployee: vi.fn(),
}));

vi.mock("@/features/my-work/client/my-work-api", () => ({
  getMyEmployee: mocks.getMyEmployee,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: ReactNode }) => <a {...props}>{children}</a>,
}));

vi.mock("@/features/auth/client/auth-provider", () => ({
  useAuth: mocks.useAuth,
}));

vi.mock("@/hooks/use-mobile", () => ({
  useIsMobile: () => false,
}));

const renderProtectedDashboardShell = (children: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <ProtectedDashboardShell>{children}</ProtectedDashboardShell>
      </TooltipProvider>
    </QueryClientProvider>,
  );

const employee = {
  id: "e1",
  branchId: "b1",
  branchName: "Mugda",
  employeeNo: "T-1001",
  fullName: "Amina",
  employeeType: "TEACHER",
  designationName: null,
};

describe("ProtectedDashboardShell", () => {
  beforeEach(() => {
    mocks.replace.mockReset();
    mocks.signOut.mockReset();
    mocks.useAuth.mockReset();
    mocks.getMyEmployee.mockReset();
    mocks.getMyEmployee.mockResolvedValue({ data: null });
  });

  it("shows My work only to a user linked to an employee", async () => {
    mocks.useAuth.mockReturnValue({
      status: "authenticated",
      accessToken: "token",
      user: { id: "user-1", name: "Amina", mustChangePassword: false },
      permissionCodes: [],
      signOut: mocks.signOut,
    });
    mocks.getMyEmployee.mockResolvedValue({ data: employee });
    renderProtectedDashboardShell(<p>Protected content</p>);
    expect(await screen.findByText("My work")).toBeInTheDocument();
    expect(mocks.getMyEmployee).toHaveBeenCalledWith("token");
  });

  it("hides My work from a user who is not an employee", async () => {
    mocks.useAuth.mockReturnValue({
      status: "authenticated",
      accessToken: "token",
      user: { id: "user-1", name: "Amina", mustChangePassword: false },
      permissionCodes: [],
      signOut: mocks.signOut,
    });
    renderProtectedDashboardShell(<p>Protected content</p>);
    await waitFor(() => expect(mocks.getMyEmployee).toHaveBeenCalled());
    expect(screen.queryByText("My work")).not.toBeInTheDocument();
  });

  it("redirects an anonymous visitor without rendering protected content", async () => {
    mocks.useAuth.mockReturnValue({
      status: "anonymous",
      user: null,
      permissionCodes: [],
      signOut: mocks.signOut,
    });
    renderProtectedDashboardShell(<p>Protected content</p>);

    expect(screen.queryByText("Protected content")).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/signin"));
  });

  it("renders authenticated content and signs out safely", async () => {
    mocks.useAuth.mockReturnValue({
      status: "authenticated",
      user: { id: "user-1", name: "Amina", mustChangePassword: false },
      permissionCodes: [],
      signOut: mocks.signOut.mockResolvedValue(undefined),
    });
    renderProtectedDashboardShell(<p>Protected content</p>);

    expect(screen.getByText("Amina")).toBeInTheDocument();
    expect(screen.getByText("Protected content")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(mocks.signOut).toHaveBeenCalledOnce();
      expect(mocks.replace).toHaveBeenCalledWith("/signin");
    });
  });

  it("sends a user with a temporary password to the change-password page", async () => {
    mocks.useAuth.mockReturnValue({
      status: "authenticated",
      user: { id: "user-1", name: "Amina", mustChangePassword: true },
      permissionCodes: [],
      signOut: mocks.signOut,
    });
    renderProtectedDashboardShell(<p>Protected content</p>);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/account/password"));
    expect(screen.getByText("Password update is required.")).toBeInTheDocument();
  });

  it("does not redirect once the password has been changed", async () => {
    mocks.useAuth.mockReturnValue({
      status: "authenticated",
      user: { id: "user-1", name: "Amina", mustChangePassword: false },
      permissionCodes: [],
      signOut: mocks.signOut,
    });
    renderProtectedDashboardShell(<p>Protected content</p>);

    expect(screen.getByRole("link", { name: "Change password" })).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});

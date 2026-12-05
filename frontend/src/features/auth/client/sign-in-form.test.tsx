import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/shared/api-error";
import { SignInForm } from "./sign-in-form";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: ReactNode }) => <a {...props}>{children}</a>,
}));

vi.mock("./auth-provider", () => ({
  useAuth: () => ({
    signIn: mocks.signIn,
    status: "anonymous",
  }),
}));

describe("SignInForm", () => {
  beforeEach(() => {
    mocks.replace.mockReset();
    mocks.signIn.mockReset();
  });

  it("shows client validation errors before sending credentials", async () => {
    const user = userEvent.setup();
    render(<SignInForm />);

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Email or phone is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it("redirects to the dashboard after a successful sign-in", async () => {
    mocks.signIn.mockResolvedValue({ id: "user-1", name: "Amina", mustChangePassword: false });
    render(<SignInForm />);

    fireEvent.change(screen.getByLabelText("Email or phone"), { target: { value: "amina@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "safe-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(mocks.signIn).toHaveBeenCalledWith({ identity: "amina@example.com", password: "safe-password" });
      expect(mocks.replace).toHaveBeenCalledWith("/dashboard");
    });
  });

  it("does not expose backend authentication details", async () => {
    mocks.signIn.mockRejectedValue(
      new ApiError("An internal authentication reason", { status: 401, code: "AUTHENTICATION_FAILED" }),
    );
    render(<SignInForm />);

    fireEvent.change(screen.getByLabelText("Email or phone"), { target: { value: "amina@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Invalid credentials or account is unavailable.")).toBeInTheDocument();
    expect(screen.queryByText("An internal authentication reason")).not.toBeInTheDocument();
  });
});

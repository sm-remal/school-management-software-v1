import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmActionButton } from "./confirm-action-button";

describe("ConfirmActionButton", () => {
  it("does not run the action on the first click", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmActionButton onConfirm={onConfirm}>Deactivate</ConfirmActionButton>);

    await userEvent.click(screen.getByRole("button", { name: "Deactivate" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("group", { name: "Confirm action" })).toBeInTheDocument();
  });

  it("runs the action once after confirmation", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmActionButton onConfirm={onConfirm}>Deactivate</ConfirmActionButton>);

    await userEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, deactivate" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Deactivate" })).toBeInTheDocument();
  });

  it("cancels without running the action", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmActionButton onConfirm={onConfirm}>Deactivate</ConfirmActionButton>);

    await userEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Deactivate" })).toBeInTheDocument();
  });
});

"use client";

import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";

type ConfirmActionButtonProps = Omit<ComponentProps<typeof Button>, "onClick"> &
  Readonly<{
    onConfirm: () => void;
    confirmMessage?: string;
    confirmLabel?: string;
  }>;

// A button that asks for an inline second click before running a reversible
// but disruptive action (for example deactivating a record). It needs no
// dialog library and keeps keyboard and screen-reader users in context.
const ConfirmActionButton = ({
  onConfirm,
  confirmMessage = "Deactivate this record? You can activate it again later.",
  confirmLabel = "Yes, deactivate",
  children,
  disabled,
  size,
  ...buttonProps
}: ConfirmActionButtonProps) => {
  const [isConfirming, setIsConfirming] = useState(false);

  if (isConfirming) {
    return (
      <span
        aria-label="Confirm action"
        className="inline-flex flex-wrap items-center justify-end gap-2"
        role="group"
      >
        <span className="text-xs text-muted-foreground">{confirmMessage}</span>
        <Button
          disabled={disabled}
          onClick={() => {
            setIsConfirming(false);
            onConfirm();
          }}
          size={size}
          type="button"
          variant="destructive"
        >
          {confirmLabel}
        </Button>
        <Button onClick={() => setIsConfirming(false)} size={size} type="button" variant="outline">
          Cancel
        </Button>
      </span>
    );
  }

  return (
    <Button {...buttonProps} disabled={disabled} onClick={() => setIsConfirming(true)} size={size}>
      {children}
    </Button>
  );
};

export { ConfirmActionButton };
export type { ConfirmActionButtonProps };

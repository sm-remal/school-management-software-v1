"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/salary-setup/client/salary-setup-shared";
import { ApiError } from "@/lib/shared/api-error";

// Props every transfer panel gets. Permissions are UX hints only; the server
// checks students.* for the branch on every request.
type TransferPanelProps = Readonly<{
  accessToken: string;
  requireCsrf: () => string;
  branchId: string;
  can: (code: string) => boolean;
  onChanged: (message: string) => Promise<void>;
  onError: (message: string) => void;
}>;

const transferMessage = (error: unknown, fallback: string): string => {
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : fallback;
  const details = error.details;
  if (Array.isArray(details) && details.length > 0 && details.every((entry) => typeof entry === "string")) {
    return `${error.message}: ${details.join(" ")}`;
  }
  return error.message;
};

// A small form asking for a reason, used to cancel, reject and the like.
const ReasonForm = ({
  title,
  hint,
  confirm,
  busy,
  onConfirm,
  onBack,
}: Readonly<{
  title: string;
  hint?: string;
  confirm: string;
  busy: boolean;
  onConfirm: (reason: string) => void;
  onBack: () => void;
}>) => {
  const [reason, setReason] = useState("");
  return (
    <form
      className="space-y-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim().length >= 3) onConfirm(reason.trim());
      }}
    >
      <p className="font-medium">{title}</p>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      <Field id="transfer-reason" label="Reason">
        <Input id="transfer-reason" maxLength={500} onChange={(event) => setReason(event.target.value)} value={reason} />
      </Field>
      <div className="flex gap-2">
        <Button disabled={busy || reason.trim().length < 3} type="submit" variant="destructive">
          {confirm}
        </Button>
        <Button onClick={onBack} type="button" variant="outline">
          Back
        </Button>
      </div>
    </form>
  );
};

export { ReasonForm, transferMessage };
export type { TransferPanelProps };

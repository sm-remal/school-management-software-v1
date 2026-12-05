"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, salaryMessage } from "@/features/salary-setup/client/salary-setup-shared";
import { type RunAction, type RunSummary, runActions } from "../types/payroll-run.types";
import { approveRun, returnRun, revokeRun, submitRun, withdrawRun } from "./payroll-run-api";

// Payroll step 5: the branch submits (or withdraws) a calculated payroll;
// Head Office approves, returns it with a reason, or revokes an approval.

const labels: Readonly<Record<RunAction, string>> = {
  submit: "Submit to Head Office",
  withdraw: "Withdraw submission",
  approve: "Approve",
  return: "Return to branch",
  revoke: "Revoke approval",
};

const confirmText: Readonly<Record<RunAction, string>> = {
  submit: "Send this payroll to Head Office for approval? It cannot be recalculated while it waits.",
  withdraw: "Take this payroll back from Head Office to fix it.",
  approve:
    "Approve this payroll? It is locked, and its advance instalments are marked deducted. Attendance, salaries, leave and advances of the month can no longer change.",
  return: "Send this payroll back to the branch with a reason.",
  revoke: "Undo the approval? The payroll opens again and its advance instalments become pending again.",
};

const needsReason = (action: RunAction) => action === "withdraw" || action === "return" || action === "revoke";

const PayrollApprovalPanel = ({
  accessToken,
  requireCsrf,
  branchId,
  month,
  run,
  rights,
  onDone,
}: Readonly<{
  accessToken: string;
  requireCsrf: () => string;
  branchId: string;
  month: string;
  run: RunSummary;
  rights: Readonly<{ update: boolean; approve: boolean }>;
  onDone: (message: string) => Promise<void>;
}>) => {
  const [action, setAction] = useState<RunAction | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const actions = runActions(run, rights);

  const mutation = useMutation({
    mutationFn: (current: RunAction) => {
      const csrf = requireCsrf();
      if (current === "submit") return submitRun(branchId, month, text.trim() || null, accessToken, csrf);
      if (current === "approve") return approveRun(branchId, month, accessToken, csrf);
      const call = current === "withdraw" ? withdrawRun : current === "return" ? returnRun : revokeRun;
      return call(branchId, month, text.trim(), accessToken, csrf);
    },
    onSuccess: async (response, current) => {
      setError(null);
      setAction(null);
      setText("");
      await onDone(`${labels[current]}: done. The payroll is now ${response.data.run?.status.toLowerCase() ?? "updated"}.`);
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "Not done.")),
  });

  const ready = action !== null && (!needsReason(action) || text.trim().length >= 3);

  return (
    <div className="space-y-3">
      <div className="space-y-1 text-sm text-muted-foreground">
        {run.submittedAt ? (
          <p>
            Submitted {run.submittedAt.slice(0, 16).replace("T", " ")}
            {run.submittedByName ? ` by ${run.submittedByName}` : ""}
            {run.submitNote ? `: ${run.submitNote}` : ""}
          </p>
        ) : null}
        {run.approvedAt ? (
          <p>
            Approved {run.approvedAt.slice(0, 16).replace("T", " ")}
            {run.approvedByName ? ` by ${run.approvedByName}` : ""}.
          </p>
        ) : null}
      </div>
      {run.status === "CALCULATED" && run.returnReason ? (
        <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Returned by Head Office
          {[run.returnedByName, run.returnedAt?.slice(0, 10)].filter(Boolean).length > 0
            ? ` (${[run.returnedByName, run.returnedAt?.slice(0, 10)].filter(Boolean).join(", ")})`
            : ""}
          : {run.returnReason}
        </p>
      ) : null}
      {actions.length > 0 && !action ? (
        <div className="flex flex-wrap gap-2">
          {actions.map((entry) => (
            <Button
              key={entry}
              onClick={() => {
                setError(null);
                setText("");
                setAction(entry);
              }}
              type="button"
              variant={entry === "return" || entry === "revoke" || entry === "withdraw" ? "outline" : "default"}
            >
              {labels[entry]}
            </Button>
          ))}
        </div>
      ) : null}
      {action ? (
        <form
          className="space-y-3 border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) mutation.mutate(action);
          }}
        >
          <p className="font-medium">{labels[action]}</p>
          <p className="text-sm text-muted-foreground">{confirmText[action]}</p>
          {action === "approve" ? null : (
            <Field id="payroll-action-text" label={needsReason(action) ? "Reason" : "Note (optional)"}>
              <Input
                id="payroll-action-text"
                maxLength={500}
                onChange={(event) => setText(event.target.value)}
                value={text}
              />
            </Field>
          )}
          <div className="flex gap-2">
            <Button
              disabled={!ready || mutation.isPending}
              type="submit"
              variant={action === "revoke" ? "destructive" : "default"}
            >
              Confirm
            </Button>
            <Button onClick={() => setAction(null)} type="button" variant="outline">
              Back
            </Button>
          </div>
        </form>
      ) : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
    </div>
  );
};

export { PayrollApprovalPanel };

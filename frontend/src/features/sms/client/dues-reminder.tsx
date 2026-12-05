"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { accountingMessage } from "@/features/accounting/client/accounting-shared";
import { useAuth } from "@/features/auth/client/auth-provider";
import { ApiError } from "@/lib/shared/api-error";
import { type DuesReminderBody, type DuesReminderResult, duesReminders } from "./sms-api";

// SMS step 12b: a reminder to the main guardian of every student on the dues
// list, with each student's own amount. It counts first, then sends.

type Filters = Omit<DuesReminderBody, "send">;

const DuesReminder = ({ branchId, filters }: Readonly<{ branchId: string; filters: Filters }>) => {
  const { accessToken, csrfToken, permissionCodes } = useAuth();
  const [preview, setPreview] = useState<DuesReminderResult | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const run = useMutation({
    mutationFn: (send: boolean) => duesReminders(branchId, { ...filters, send }, accessToken ?? "", requireCsrf()),
    onSuccess: (response, send) => {
      setError(null);
      if (send) {
        setPreview(null);
        setDone(`${response.data.queued} reminder(s) queued. See them in the SMS log.`);
      } else {
        setDone(null);
        setPreview(response.data);
      }
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The reminders could not be prepared.")),
  });

  if (!permissionCodes.includes("communication.create")) return null;

  return (
    <div className="space-y-2 border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={run.isPending} onClick={() => run.mutate(false)} size="sm" type="button" variant="outline">
          Send reminder SMS…
        </Button>
        <span className="text-xs text-muted-foreground">To the main guardian of every student on this list, with their own amount.</span>
      </div>
      {preview ? (
        <div className="space-y-2 text-sm">
          <p>
            {preview.students} student(s): {preview.withNumber} with a mobile number, {preview.withoutNumber} without
            (they are logged as failed). Total due ৳{preview.totalDue.toLocaleString("en-IN")}.
          </p>
          {preview.sample ? <p className="border border-border bg-muted/40 p-2 text-xs">{preview.sample}</p> : null}
          <div className="flex gap-2">
            <Button disabled={run.isPending || preview.withNumber === 0} onClick={() => run.mutate(true)} size="sm" type="button">
              Send {preview.withNumber} SMS
            </Button>
            <Button onClick={() => setPreview(null)} size="sm" type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {done ? <p className="text-sm text-emerald-700">{done}</p> : null}
      {error ? <ErrorState description={error} title="Not sent" /> : null}
    </div>
  );
};

export { DuesReminder };

"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { feeMessage } from "@/features/fees/client/fee-shared";
import { ApiError } from "@/lib/shared/api-error";
import { type DuesState, duesLabel, type WaiverKind } from "../types/exam-due.types";
import { waiveDues, withdrawWaiver } from "./exam-due-api";

type DuesRow = Readonly<{
  studentId: string;
  name: string;
  rollNumber: string | null;
  section: string | null;
  dues?: DuesState | null;
}>;

type Props = Readonly<{
  branchId: string;
  kind: WaiverKind;
  target: Readonly<{ examId: string }> | Readonly<{ academicYearId: string }>;
  rows: readonly DuesRow[];
  title: string;
  onChanged: () => Promise<unknown> | void;
}>;

// Students held back for unpaid fees, with Waive and Withdraw for the head of
// institution (results.approve) or the branch admin (fees.approve). Shown
// only when someone has dues.
const DuesWaiverList = ({ branchId, kind, target, rows, title, onChanged }: Props) => {
  const { accessToken, csrfToken, permissionCodes } = useAuth();
  // The head of institution or the branch admin (the server checks the branch).
  const canWaive = permissionCodes.includes("results.approve") || permissionCodes.includes("fees.approve");
  const [open, setOpen] = useState<{ studentId: string; action: "waive" | "withdraw" } | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const marked = rows.filter((row) => duesLabel(row.dues) !== "");

  const mutation = useMutation({
    mutationFn: async (input: { row: DuesRow; action: "waive" | "withdraw" }) => {
      if (!accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      }
      if (input.action === "withdraw") {
        const waiverId = input.row.dues?.waiver?.id ?? "";
        return withdrawWaiver(branchId, waiverId, reason.trim(), accessToken, csrfToken);
      }
      return waiveDues(
        branchId,
        { kind, ...target, studentId: input.row.studentId, reason: reason.trim() },
        accessToken,
        csrfToken,
      );
    },
    onSuccess: async () => {
      setOpen(null);
      setReason("");
      await onChanged();
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The waiver could not be saved.")),
  });

  if (marked.length === 0) return null;
  const withheld = marked.filter((row) => row.dues?.withheld).length;

  return (
    <div className="space-y-2 border border-border bg-amber-50/60 p-3 text-sm dark:bg-amber-950/20">
      <p className="font-medium">
        {title}: {withheld} withheld, {marked.length - withheld} waived
        {marked[0]?.dues?.upToMonth ? ` (fees up to ${marked[0].dues.upToMonth})` : ""}
      </p>
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      <ul className="divide-y divide-border">
        {marked.map((row) => {
          const isOpen = open?.studentId === row.studentId;
          return (
            <li className="space-y-2 py-2" key={row.studentId}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium">{row.name}</span>
                  {row.rollNumber ? `, roll ${row.rollNumber}` : ""}
                  {row.section ? `, section ${row.section}` : ""} —{" "}
                  <span className={row.dues?.withheld ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}>
                    {duesLabel(row.dues)}
                  </span>
                  {row.dues?.waiver ? (
                    <span className="block text-xs text-muted-foreground">
                      Waived by {row.dues.waiver.byName ?? "—"} on {row.dues.waiver.at.slice(0, 10)}: {row.dues.waiver.reason}
                    </span>
                  ) : null}
                </span>
                {canWaive && !isOpen ? (
                  <Button
                    onClick={() => {
                      setError(null);
                      setReason("");
                      setOpen({ studentId: row.studentId, action: row.dues?.waiver ? "withdraw" : "waive" });
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {row.dues?.waiver ? "Withdraw waiver" : "Waive"}
                  </Button>
                ) : null}
              </div>
              {isOpen && open ? (
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    aria-label="Reason (kept on record)"
                    className="min-w-64 flex-1"
                    maxLength={500}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Reason (kept on record)"
                    value={reason}
                  />
                  <Button
                    disabled={reason.trim().length < 3 || mutation.isPending}
                    onClick={() => mutation.mutate({ row, action: open.action })}
                    size="sm"
                    type="button"
                  >
                    {open.action === "waive" ? "Waive" : "Withdraw"}
                  </Button>
                  <Button onClick={() => setOpen(null)} size="sm" type="button" variant="outline">
                    Close
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export { DuesWaiverList };

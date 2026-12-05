"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { describeBalance, type LeaveBalances, type LeaveType } from "../types/leave.types";
import { createLeaveRequest, previewLeave } from "./leave-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

type LeaveRequestFormProps = Readonly<{
  branchId: string;
  accessToken: string;
  types: readonly LeaveType[];
  balances: LeaveBalances | undefined;
  requireCsrf: () => string;
  onCreated: () => void;
  onClose: () => void;
}>;

const LeaveRequestForm = ({
  branchId,
  accessToken,
  types,
  balances,
  requireCsrf,
  onCreated,
  onClose,
}: LeaveRequestFormProps) => {
  const activeTypes = types.filter((type) => type.status === "ACTIVE");
  const employees = balances?.employees ?? [];
  const [employeeId, setEmployeeId] = useState("");
  const [leaveTypeId, setLeaveTypeId] = useState(activeTypes[0]?.id ?? "");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const rangeReady = employeeId !== "" && fromDate !== "" && toDate !== "" && toDate >= fromDate;
  const previewQuery = useQuery({
    enabled: rangeReady,
    queryKey: queryKeys.leave.preview(branchId, employeeId, fromDate, toDate),
    queryFn: () => previewLeave(branchId, employeeId, fromDate, toDate, accessToken),
    retry: false,
  });

  const employee = employees.find((row) => row.employeeId === employeeId);
  const balance = employee?.balances.find((row) => row.leaveTypeId === leaveTypeId);

  const createMutation = useMutation({
    mutationFn: () =>
      createLeaveRequest(
        branchId,
        { employeeId, leaveTypeId, fromDate, toDate, reason: reason.trim() || null },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: () => {
      setError(null);
      onCreated();
    },
    onError: (mutationError) =>
      setError(mutationError instanceof ApiError ? mutationError.message : "The application could not be saved."),
  });

  if (activeTypes.length === 0) {
    return (
      <p className="border border-border bg-muted/40 p-3 text-sm">
        Add a leave type first (Leave types tab). Only an organization-wide administrator can do that.
      </p>
    );
  }

  return (
    <form
      className="space-y-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        createMutation.mutate();
      }}
    >
      <h3 className="text-sm font-semibold">New leave application</h3>
      {error ? <ErrorState description={error} title="Application not saved" /> : null}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className="block space-y-1 text-sm" htmlFor="leave-employee">
          <span>Employee</span>
          <select
            className={selectClassName}
            id="leave-employee"
            onChange={(event) => setEmployeeId(event.target.value)}
            value={employeeId}
          >
            <option value="">Choose an employee</option>
            {employees.map((row) => (
              <option key={row.employeeId} value={row.employeeId}>
                {row.fullName} ({row.employeeNo})
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm" htmlFor="leave-type">
          <span>Leave type</span>
          <select
            className={selectClassName}
            id="leave-type"
            onChange={(event) => setLeaveTypeId(event.target.value)}
            value={leaveTypeId}
          >
            {activeTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
                {type.isPaid ? "" : " (unpaid)"}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm" htmlFor="leave-from">
          <span>From</span>
          <Input className="h-10" id="leave-from" onChange={(event) => setFromDate(event.target.value)} type="date" value={fromDate} />
        </label>
        <label className="block space-y-1 text-sm" htmlFor="leave-to">
          <span>To</span>
          <Input
            className="h-10"
            id="leave-to"
            min={fromDate || undefined}
            onChange={(event) => setToDate(event.target.value)}
            type="date"
            value={toDate}
          />
        </label>
      </div>
      <label className="block space-y-1 text-sm" htmlFor="leave-reason">
        <span>Reason (optional)</span>
        <Input
          id="leave-reason"
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. Family wedding in Sylhet"
          value={reason}
        />
      </label>

      <div className="text-sm" role="status">
        {employee ? <p>Balance: {describeBalance(balance)}</p> : null}
        {rangeReady && previewQuery.isSuccess ? (
          <p>
            <strong>{previewQuery.data.data.days}</strong> working day(s) out of {previewQuery.data.data.calendarDays}{" "}
            (Fridays and holidays are not counted).
          </p>
        ) : null}
        {rangeReady && previewQuery.isError ? (
          <p className="text-destructive">
            {previewQuery.error instanceof ApiError ? previewQuery.error.message : "Days could not be counted."}
          </p>
        ) : null}
      </div>

      <div className="flex gap-2">
        <Button disabled={!rangeReady || leaveTypeId === "" || createMutation.isPending} type="submit">
          {createMutation.isPending ? "Submitting…" : "Submit application"}
        </Button>
        <Button onClick={onClose} type="button" variant="outline">
          Close
        </Button>
      </div>
    </form>
  );
};

export { LeaveRequestForm };

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { describeBalance, type LeaveRequest, type LeaveStatus, leaveStatusLabels } from "../types/leave.types";
import { actOnLeaveRequest, getLeaveBalances, type LeaveAction, listLeaveRequests, listLeaveTypes } from "./leave-api";
import { LeaveRequestForm } from "./leave-request-form";
import { LeaveTypesPanel } from "./leave-types-panel";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string => (error instanceof ApiError ? error.message : fallback);

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

type View = "requests" | "balances" | "types";
const viewLabels: Readonly<Record<View, string>> = {
  requests: "Applications",
  balances: "Balances",
  types: "Leave types",
};

const actionLabels: Readonly<Record<LeaveAction, string>> = {
  approve: "Approve",
  reject: "Reject",
  cancel: "Cancel leave",
};

const LeaveManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const thisYear = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric" }).format(new Date()));
  const [view, setView] = useState<View>("requests");
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [year, setYear] = useState(thisYear);
  const [status, setStatus] = useState<LeaveStatus | "">("PENDING");
  const [showForm, setShowForm] = useState(false);
  const [acting, setActing] = useState<{ id: string; action: LeaveAction } | null>(null);
  const [remarks, setRemarks] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;
  const canCreate = permissionCodes.includes("leave.create");
  const canApprove = permissionCodes.includes("leave.approve");
  const canManageTypes = permissionCodes.includes("leave.update");

  const typesQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.leave.types(),
    queryFn: () => listLeaveTypes(accessToken ?? ""),
  });
  const balancesQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.leave.balances(branchId ?? "", year),
    queryFn: () => getLeaveBalances(branchId ?? "", year, accessToken ?? ""),
  });
  const requestsQuery = useQuery({
    enabled: ready && view === "requests",
    queryKey: queryKeys.leave.requests(branchId ?? "", year, status),
    queryFn: () => listLeaveRequests(branchId ?? "", { year, status: status || undefined }, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.leave.root() });
    // Approved leave shows on the staff attendance sheet and summary.
    void queryClient.invalidateQueries({ queryKey: ["staff-attendance"] });
  };

  const actionMutation = useMutation({
    mutationFn: (input: { id: string; action: LeaveAction; remarks: string | null }) =>
      actOnLeaveRequest(branchId ?? "", input.id, input.action, input.remarks, accessToken ?? "", requireCsrf()),
    onSuccess: () => {
      setActing(null);
      setRemarks("");
      setActionError(null);
      refresh();
    },
    onError: (error) => setActionError(messageOf(error, "The action could not be completed.")),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const actionsFor = (request: LeaveRequest): LeaveAction[] => {
    if (request.status === "PENDING") {
      return [...(canApprove ? (["approve", "reject"] as const) : []), ...(canCreate ? (["cancel"] as const) : [])];
    }
    return request.status === "APPROVED" && canApprove ? ["cancel"] : [];
  };
  // Rejecting and cancelling an approved leave need a reason.
  const needsRemarks = (request: LeaveRequest, action: LeaveAction) =>
    action === "reject" || (action === "cancel" && request.status === "APPROVED");

  const renderRequests = (): ReactNode => {
    if (requestsQuery.isPending) return <LoadingState label="Loading applications" />;
    if (requestsQuery.isError) {
      return <ErrorState description={messageOf(requestsQuery.error, "Please try again.")} title="Applications could not be loaded" />;
    }
    const requests = requestsQuery.data.data;
    if (requests.length === 0) {
      return <EmptyState description="No leave applications match these filters." title="No applications" />;
    }
    return (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Employee</th>
              <th className="px-3 py-3">Leave</th>
              <th className="px-3 py-3">Dates</th>
              <th className="px-3 py-3 text-right">Days</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {requests.map((request) => {
              const actions = actionsFor(request);
              const isActing = acting?.id === request.id;
              return (
                <tr className="align-top" key={request.id}>
                  <td className="px-3 py-2">
                    <span className="block font-medium">{request.employee.fullName}</span>
                    <span className="text-xs text-muted-foreground">{request.employee.employeeNo}</span>
                  </td>
                  <td className="px-3 py-2">
                    <span className="block">
                      {request.leaveType.name}
                      {request.leaveType.isPaid ? "" : " (unpaid)"}
                    </span>
                    {request.reason ? <span className="block text-xs text-muted-foreground">{request.reason}</span> : null}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {request.fromDate === request.toDate ? request.fromDate : `${request.fromDate} → ${request.toDate}`}
                  </td>
                  <td className="px-3 py-2 text-right">{request.days}</td>
                  <td className="px-3 py-2">
                    <span className={`border px-2 py-0.5 text-xs ${leaveStatusLabels[request.status].className}`}>
                      {leaveStatusLabels[request.status].label}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {request.reviewedByName ? `by ${request.reviewedByName}` : `entered by ${request.createdByName ?? "—"}`}
                    </span>
                    {request.reviewRemarks ? <span className="block text-xs">“{request.reviewRemarks}”</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {isActing && acting ? (
                      <div className="ml-auto flex max-w-xs flex-col items-end gap-2">
                        {needsRemarks(request, acting.action) || acting.action === "approve" ? (
                          <Input
                            aria-label="Remarks"
                            className="h-8"
                            maxLength={500}
                            onChange={(event) => setRemarks(event.target.value)}
                            placeholder={needsRemarks(request, acting.action) ? "Reason (required)" : "Remarks (optional)"}
                            value={remarks}
                          />
                        ) : null}
                        <div className="flex gap-2">
                          <Button
                            disabled={
                              actionMutation.isPending || (needsRemarks(request, acting.action) && remarks.trim() === "")
                            }
                            onClick={() =>
                              actionMutation.mutate({ id: request.id, action: acting.action, remarks: remarks.trim() || null })
                            }
                            size="sm"
                            type="button"
                            variant={acting.action === "approve" ? "default" : "destructive"}
                          >
                            Confirm {actionLabels[acting.action].toLowerCase()}
                          </Button>
                          <Button onClick={() => setActing(null)} size="sm" type="button" variant="outline">
                            Back
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-2">
                        {actions.map((action) => (
                          <Button
                            key={action}
                            onClick={() => {
                              setActing({ id: request.id, action });
                              setRemarks("");
                              setActionError(null);
                            }}
                            size="sm"
                            type="button"
                            variant={action === "approve" ? "default" : "outline"}
                          >
                            {request.status === "PENDING" && action === "cancel" ? "Withdraw" : actionLabels[action]}
                          </Button>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderBalances = (): ReactNode => {
    if (balancesQuery.isPending) return <LoadingState label="Loading balances" />;
    if (balancesQuery.isError) {
      return <ErrorState description={messageOf(balancesQuery.error, "Please try again.")} title="Balances could not be loaded" />;
    }
    const { leaveTypes, employees } = balancesQuery.data.data;
    if (leaveTypes.length === 0) return <EmptyState description="Add leave types first." title="No leave types" />;
    if (employees.length === 0) return <EmptyState description="No active employees in this branch." title="No employees" />;
    return (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Employee</th>
              {leaveTypes.map((type) => (
                <th className="px-3 py-3" key={type.id}>
                  {type.name}
                  <span className="block font-normal normal-case">
                    {type.annualQuota === null ? "no limit" : `${type.annualQuota} days/year`}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {employees.map((employee) => (
              <tr key={employee.employeeId}>
                <td className="px-3 py-2">
                  <span className="block font-medium">{employee.fullName}</span>
                  <span className="text-xs text-muted-foreground">{employee.employeeNo}</span>
                </td>
                {leaveTypes.map((type) => (
                  <td className="px-3 py-2" key={type.id}>
                    {describeBalance(employee.balances.find((balance) => balance.leaveTypeId === type.id))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderTypes = (): ReactNode => {
    if (typesQuery.isPending) return <LoadingState label="Loading leave types" />;
    if (typesQuery.isError) {
      return <ErrorState description={messageOf(typesQuery.error, "Please try again.")} title="Leave types could not be loaded" />;
    }
    return (
      <LeaveTypesPanel
        accessToken={accessToken}
        canManage={canManageTypes}
        requireCsrf={requireCsrf}
        types={typesQuery.data.data}
      />
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Leave applications for teachers and staff. Approved leave appears on the staff attendance sheet."
        title="Leave"
      />
      <div className="flex flex-wrap gap-2" role="tablist">
        {(Object.keys(viewLabels) as View[]).map((option) => (
          <Button
            aria-selected={view === option}
            key={option}
            onClick={() => setView(option)}
            role="tab"
            type="button"
            variant={view === option ? "default" : "outline"}
          >
            {viewLabels[option]}
          </Button>
        ))}
      </div>

      {view !== "types" ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Field id="leave-branch" label="Branch">
            <select
              className={selectClassName}
              id="leave-branch"
              onChange={(event) => {
                setSelectedBranchId(event.target.value);
                setShowForm(false);
              }}
              value={branchId ?? ""}
            >
              {assignedBranches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="leave-year" label="Year">
            <select
              className={selectClassName}
              id="leave-year"
              onChange={(event) => setYear(Number(event.target.value))}
              value={year}
            >
              {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </Field>
          {view === "requests" ? (
            <Field id="leave-status" label="Status">
              <select
                className={selectClassName}
                id="leave-status"
                onChange={(event) => setStatus(event.target.value as LeaveStatus | "")}
                value={status}
              >
                <option value="">All</option>
                {(Object.keys(leaveStatusLabels) as LeaveStatus[]).map((option) => (
                  <option key={option} value={option}>
                    {leaveStatusLabels[option].label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>
      ) : null}

      {view === "requests" ? (
        <div className="space-y-4">
          {actionError ? <ErrorState description={actionError} title="Action not completed" /> : null}
          {canCreate && !showForm ? (
            <Button onClick={() => setShowForm(true)} type="button">
              New application
            </Button>
          ) : null}
          {canCreate && showForm ? (
            <LeaveRequestForm
              accessToken={accessToken}
              balances={balancesQuery.data?.data}
              branchId={branchId ?? ""}
              key={branchId}
              onClose={() => setShowForm(false)}
              onCreated={() => {
                setShowForm(false);
                setStatus("PENDING");
                refresh();
              }}
              requireCsrf={requireCsrf}
              types={typesQuery.data?.data ?? []}
            />
          ) : null}
          {renderRequests()}
        </div>
      ) : null}
      {view === "balances" ? renderBalances() : null}
      {view === "types" ? renderTypes() : null}
    </section>
  );
};

export { LeaveManagement };

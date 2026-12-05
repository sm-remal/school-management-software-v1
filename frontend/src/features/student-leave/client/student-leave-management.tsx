"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { type LeaveStatus, leaveStatusLabels } from "@/features/leave/types/leave.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { describeStudent, type StudentLeaveRequest } from "../types/student-leave.types";
import { actOnStudentLeave, listStudentLeave, type StudentLeaveAction } from "./student-leave-api";
import { StudentLeaveForm } from "./student-leave-form";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string => (error instanceof ApiError ? error.message : fallback);

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

const actionLabels: Readonly<Record<StudentLeaveAction, string>> = {
  approve: "Approve",
  reject: "Reject",
  cancel: "Cancel leave",
};

const StudentLeaveManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const thisYear = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric" }).format(new Date()));
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [year, setYear] = useState(thisYear);
  const [status, setStatus] = useState<LeaveStatus | "">("PENDING");
  const [showForm, setShowForm] = useState(false);
  const [acting, setActing] = useState<{ id: string; action: StudentLeaveAction } | null>(null);
  const [remarks, setRemarks] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;
  const canCreate = permissionCodes.includes("student-leave.create");
  const canApprove = permissionCodes.includes("student-leave.approve");

  const requestsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.studentLeave.requests(branchId ?? "", year, status),
    queryFn: () => listStudentLeave(branchId ?? "", { year, status: status || undefined }, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.studentLeave.root() });
    // Approved leave shows on the student attendance sheet.
    void queryClient.invalidateQueries({ queryKey: ["attendance"] });
  };

  const actionMutation = useMutation({
    mutationFn: (input: { id: string; action: StudentLeaveAction; remarks: string | null }) =>
      actOnStudentLeave(branchId ?? "", input.id, input.action, input.remarks, accessToken ?? "", requireCsrf()),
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

  const actionsFor = (request: StudentLeaveRequest): StudentLeaveAction[] => {
    if (request.status === "PENDING") {
      return [...(canApprove ? (["approve", "reject"] as const) : []), ...(canCreate ? (["cancel"] as const) : [])];
    }
    return request.status === "APPROVED" && canApprove ? ["cancel"] : [];
  };
  const needsRemarks = (request: StudentLeaveRequest, action: StudentLeaveAction) =>
    action === "reject" || (action === "cancel" && request.status === "APPROVED");

  const renderRequests = (): ReactNode => {
    if (requestsQuery.isPending) return <LoadingState label="Loading leave" />;
    if (requestsQuery.isError) {
      return <ErrorState description={messageOf(requestsQuery.error, "Please try again.")} title="Leave could not be loaded" />;
    }
    const requests = requestsQuery.data.data;
    if (requests.length === 0) {
      return <EmptyState description="No student leave matches these filters." title="No leave" />;
    }
    return (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Student</th>
              <th className="px-3 py-3">Reason</th>
              <th className="px-3 py-3">Dates</th>
              <th className="px-3 py-3 text-right">Days</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {requests.map((request) => {
              const actions = actionsFor(request);
              const currentAction = acting?.id === request.id ? acting.action : null;
              return (
                <tr className="align-top" key={request.id}>
                  <td className="px-3 py-2">
                    <span className="block font-medium">{request.student?.fullName ?? "—"}</span>
                    {request.student ? (
                      <span className="text-xs text-muted-foreground">{describeStudent(request.student)}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <span className="block">{request.reason}</span>
                    {request.requestedBy ? (
                      <span className="block text-xs text-muted-foreground">Requested by: {request.requestedBy}</span>
                    ) : null}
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
                    {currentAction ? (
                      <div className="ml-auto flex max-w-xs flex-col items-end gap-2">
                        <Input
                          aria-label="Remarks"
                          className="h-8"
                          maxLength={500}
                          onChange={(event) => setRemarks(event.target.value)}
                          placeholder={needsRemarks(request, currentAction) ? "Reason (required)" : "Remarks (optional)"}
                          value={remarks}
                        />
                        <div className="flex gap-2">
                          <Button
                            disabled={
                              actionMutation.isPending || (needsRemarks(request, currentAction) && remarks.trim() === "")
                            }
                            onClick={() =>
                              actionMutation.mutate({ id: request.id, action: currentAction, remarks: remarks.trim() || null })
                            }
                            size="sm"
                            type="button"
                            variant={currentAction === "approve" ? "default" : "destructive"}
                          >
                            Confirm {actionLabels[currentAction].toLowerCase()}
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

  return (
    <section className="space-y-6">
      <PageHeader
        description="Record leave for students (usually on a guardian's request). Approved leave appears on the attendance sheet."
        title="Student leave"
      />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Field id="student-leave-branch" label="Branch">
          <select
            className={selectClassName}
            id="student-leave-branch"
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
        <Field id="student-leave-year" label="Year">
          <select
            className={selectClassName}
            id="student-leave-year"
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
        <Field id="student-leave-status" label="Status">
          <select
            className={selectClassName}
            id="student-leave-status"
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
      </div>

      {actionError ? <ErrorState description={actionError} title="Action not completed" /> : null}
      {canCreate && !showForm ? (
        <Button onClick={() => setShowForm(true)} type="button">
          New student leave
        </Button>
      ) : null}
      {canCreate && showForm ? (
        <StudentLeaveForm
          accessToken={accessToken}
          branchId={branchId ?? ""}
          key={branchId}
          onClose={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false);
            setStatus("PENDING");
            refresh();
          }}
          requireCsrf={requireCsrf}
        />
      ) : null}
      {renderRequests()}
    </section>
  );
};

export { StudentLeaveManagement };

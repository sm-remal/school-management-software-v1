"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { describeBalance, leaveStatusLabels } from "@/features/leave/types/leave.types";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { applyForLeave, getMyLeave, previewMyLeave, withdrawMyLeave } from "./my-work-api";

// "My leave": staff apply for their own leave and follow it (client decision
// 27). The branch admin approves it on the Leave page. See docs/MY_WORK.md.

const errorText = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

const emptyForm = { leaveTypeId: "", fromDate: "", toDate: "", reason: "" };

const MyLeave = () => {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [form, setForm] = useState(emptyForm);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const token = accessToken ?? "";

  const leaveQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.me.leave(year),
    queryFn: () => getMyLeave(year, token),
  });
  const datesReady = form.fromDate !== "" && form.toDate !== "" && form.toDate >= form.fromDate;
  const previewQuery = useQuery({
    enabled: accessToken !== null && datesReady,
    queryKey: queryKeys.me.preview(form.fromDate, form.toDate),
    queryFn: () => previewMyLeave(form.fromDate, form.toDate, token),
    retry: false,
  });

  const refresh = async (message: string) => {
    setActionError(null);
    setNotice(message);
    await queryClient.invalidateQueries({ queryKey: ["me", "leave"] });
  };
  const applyMutation = useMutation({
    mutationFn: () =>
      applyForLeave(
        {
          leaveTypeId: form.leaveTypeId,
          fromDate: form.fromDate,
          toDate: form.toDate,
          reason: form.reason.trim() || null,
        },
        token,
      ),
    onSuccess: async (response) => {
      setForm(emptyForm);
      await refresh(`Your application for ${response.data.days} day(s) was sent. The branch admin will review it.`);
    },
    onError: (error) => {
      setNotice(null);
      setActionError(errorText(error, "The application could not be sent."));
    },
  });
  const withdrawMutation = useMutation({
    mutationFn: (requestId: string) => withdrawMyLeave(requestId, token),
    onSuccess: async () => refresh("Your application was withdrawn."),
    onError: (error) => {
      setNotice(null);
      setActionError(errorText(error, "The application could not be withdrawn."));
    },
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (leaveQuery.isPending) return <LoadingState label="Loading your leave" />;
  if (leaveQuery.isError) {
    return <ErrorState description={errorText(leaveQuery.error, "Please try again.")} title="Your leave could not be loaded" />;
  }

  const data = leaveQuery.data.data;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.leaveTypeId && datesReady) applyMutation.mutate();
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description={`${data.employee.fullName} (${data.employee.employeeNo}) · ${data.employee.branchName}. Fridays and holidays are not counted as leave days.`}
        title="My leave"
      />

      <div className="max-w-xs">
        <Field id="my-leave-year" label="Year">
          <select
            className={selectClassName}
            id="my-leave-year"
            onChange={(event) => setYear(Number(event.target.value))}
            value={year}
          >
            {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {data.leaveTypes.length === 0 ? (
        <EmptyState description="No leave types are set up yet. Ask the office." title="No leave types" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.leaveTypes.map((type) => (
            <div className="border border-border bg-card p-3" key={type.id}>
              <p className="text-sm font-medium">
                {type.name}
                {type.isPaid ? "" : " (unpaid)"}
              </p>
              <p className="text-lg font-semibold">
                {describeBalance(data.balances.find((balance) => balance.leaveTypeId === type.id))}
              </p>
            </div>
          ))}
        </div>
      )}

      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {actionError ? <ErrorState description={actionError} title="Not done" /> : null}

      {data.leaveTypes.length > 0 ? (
        <form className="space-y-4 border border-border bg-card p-4" onSubmit={submit}>
          <h2 className="font-heading text-lg font-semibold">Apply for leave</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field id="my-leave-type" label="Leave type">
              <select
                className={selectClassName}
                id="my-leave-type"
                onChange={(event) => setForm({ ...form, leaveTypeId: event.target.value })}
                value={form.leaveTypeId}
              >
                <option value="">Choose</option>
                {data.leaveTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="my-leave-from" label="From">
              <Input
                id="my-leave-from"
                onChange={(event) => setForm({ ...form, fromDate: event.target.value })}
                type="date"
                value={form.fromDate}
              />
            </Field>
            <Field id="my-leave-to" label="To">
              <Input
                id="my-leave-to"
                min={form.fromDate || undefined}
                onChange={(event) => setForm({ ...form, toDate: event.target.value })}
                type="date"
                value={form.toDate}
              />
            </Field>
            <Field id="my-leave-reason" label="Reason (optional)">
              <Input
                id="my-leave-reason"
                maxLength={500}
                onChange={(event) => setForm({ ...form, reason: event.target.value })}
                value={form.reason}
              />
            </Field>
          </div>
          {datesReady && previewQuery.data ? (
            <p className="text-sm">
              {previewQuery.data.data.days} working day(s) out of {previewQuery.data.data.calendarDays} calendar day(s).
            </p>
          ) : null}
          {datesReady && previewQuery.isError ? (
            <p className="text-sm text-amber-800">{errorText(previewQuery.error, "These dates cannot be used.")}</p>
          ) : null}
          <Button disabled={!form.leaveTypeId || !datesReady || applyMutation.isPending} type="submit">
            {applyMutation.isPending ? "Sending…" : "Send application"}
          </Button>
        </form>
      ) : null}

      <div className="space-y-2">
        <h2 className="font-heading text-lg font-semibold">My applications in {year}</h2>
        {data.requests.length === 0 ? (
          <p className="text-sm text-muted-foreground">No applications.</p>
        ) : (
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Leave</th>
                  <th className="px-3 py-2">Dates</th>
                  <th className="px-3 py-2">Days</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.requests.map((request) => {
                  const status = leaveStatusLabels[request.status];
                  return (
                    <tr key={request.id}>
                      <td className="px-3 py-2">
                        {request.leaveType.name}
                        {request.reason ? (
                          <span className="block text-xs text-muted-foreground">{request.reason}</span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {request.fromDate === request.toDate ? request.fromDate : `${request.fromDate} to ${request.toDate}`}
                      </td>
                      <td className="px-3 py-2">{request.days}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-block border px-2 py-0.5 text-xs ${status.className}`}>{status.label}</span>
                        {request.reviewRemarks ? (
                          <span className="block text-xs text-muted-foreground">{request.reviewRemarks}</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {request.status === "PENDING" ? (
                          <Button
                            disabled={withdrawMutation.isPending}
                            onClick={() => withdrawMutation.mutate(request.id)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Withdraw
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          To cancel leave that was already approved, ask the office.
        </p>
      </div>
    </section>
  );
};

export { MyLeave };

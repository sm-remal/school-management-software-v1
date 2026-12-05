"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { accountingMessage } from "@/features/accounting/client/accounting-shared";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  eventLabels,
  type MessageEvent,
  type MessageStatus,
  type SmsFilters,
  type SmsMessage,
  statusLabels,
} from "../types/sms.types";
import { cancelMessage, getStatus, listMessages, retryMessage } from "./sms-api";

// SMS log (step 12a): every message of a branch, newest first. A failed
// message can be sent again and a waiting one cancelled. See docs/SMS.md.

const emptyFilters: SmsFilters = { status: "", event: "", from: "", to: "", search: "", page: 1 };
const statuses: readonly MessageStatus[] = ["QUEUED", "PROCESSING", "SENT", "DELIVERED", "FAILED", "CANCELLED"];
const events: readonly MessageEvent[] = [
  "ABSENCE",
  "DUES_REMINDER",
  "FEE_RECEIPT",
  "RESULT_PUBLISHED",
  "LEAVE_DECISION",
  "NOTICE",
  "SUBSTITUTE",
  "TEST",
  "BULK",
];

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(
        new Date(iso),
      )
    : "—";

const statusClass = (status: MessageStatus): string =>
  status === "SENT" || status === "DELIVERED"
    ? "text-emerald-700"
    : status === "FAILED"
      ? "text-destructive"
      : "text-muted-foreground";

const BranchLog = ({
  accessToken,
  branchId,
  requireCsrf,
  canAct,
}: Readonly<{ accessToken: string; branchId: string; requireCsrf: () => string; canAct: boolean }>) => {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<SmsFilters>(emptyFilters);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<SmsFilters>) => setFilters({ ...filters, page: 1, ...patch });

  const statusQuery = useQuery({
    queryKey: queryKeys.sms.status(branchId),
    queryFn: () => getStatus(branchId, accessToken),
  });
  const logQuery = useQuery({
    queryKey: queryKeys.sms.log(branchId, JSON.stringify(filters)),
    queryFn: () => listMessages(branchId, filters, accessToken),
    // While a shown message waits or is being sent, look again every 15 seconds.
    refetchInterval: (query) =>
      query.state.data?.data.items.some((message) => message.status === "QUEUED" || message.status === "PROCESSING")
        ? 15_000
        : false,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.sms.all() });
  const actMutation = useMutation({
    mutationFn: ({ message, action }: { message: SmsMessage; action: "retry" | "cancel" }) =>
      action === "retry"
        ? retryMessage(branchId, message.id, accessToken, requireCsrf())
        : cancelMessage(branchId, message.id, accessToken, requireCsrf()),
    onSuccess: async () => {
      setError(null);
      await refresh();
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "Not done.")),
  });

  const counts = statusQuery.data?.data.counts ?? {};
  const page = logQuery.data?.data;
  const pages = page ? Math.max(1, Math.ceil(page.total / page.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 text-sm">
        {statuses.map((status) => (
          <span key={status}>
            <span className="text-muted-foreground">{statusLabels[status]}:</span>{" "}
            <span className="font-medium tabular-nums">{counts[status] ?? 0}</span>
          </span>
        ))}
        <Button onClick={() => void refresh()} size="sm" type="button" variant="outline">
          Refresh
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-5">
        <Field id="sms-from" label="From">
          <Input id="sms-from" onChange={(event) => set({ from: event.target.value })} type="date" value={filters.from} />
        </Field>
        <Field id="sms-to" label="To">
          <Input id="sms-to" onChange={(event) => set({ to: event.target.value })} type="date" value={filters.to} />
        </Field>
        <Field id="sms-event" label="Message">
          <select
            className={selectClassName}
            id="sms-event"
            onChange={(event) => set({ event: event.target.value as MessageEvent | "" })}
            value={filters.event}
          >
            <option value="">All</option>
            {events.map((event) => (
              <option key={event} value={event}>
                {eventLabels[event]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="sms-status" label="Status">
          <select
            className={selectClassName}
            id="sms-status"
            onChange={(event) => set({ status: event.target.value as MessageStatus | "" })}
            value={filters.status}
          >
            <option value="">All</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="sms-search" label="Search">
          <Input
            id="sms-search"
            onChange={(event) => set({ search: event.target.value })}
            placeholder="Number or text"
            value={filters.search}
          />
        </Field>
      </div>
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {logQuery.isPending ? <LoadingState label="Loading the SMS log" /> : null}
      {logQuery.isError ? (
        <ErrorState description={accountingMessage(logQuery.error, "Please try again.")} title="The SMS log could not be loaded" />
      ) : null}
      {page && page.items.length === 0 ? (
        <EmptyState description="Messages appear here once they are made." title="No messages" />
      ) : null}
      {page && page.items.length > 0 ? (
        <>
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-3">Made</th>
                  <th className="px-3 py-3">Message</th>
                  <th className="px-3 py-3">To</th>
                  <th className="px-3 py-3">Text</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {page.items.map((message) => (
                  <tr key={message.id}>
                    <td className="whitespace-nowrap px-3 py-2">{when(message.createdAt)}</td>
                    <td className="px-3 py-2">{message.event ? eventLabels[message.event] : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{message.recipient}</td>
                    <td className="max-w-md px-3 py-2">
                      {message.body}
                      <span className="block text-xs text-muted-foreground">
                        {message.characters} characters · {message.parts} SMS
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`font-medium ${statusClass(message.status)}`}>{statusLabels[message.status]}</span>
                      <span className="block text-xs text-muted-foreground">
                        {message.status === "SENT" || message.status === "DELIVERED"
                          ? `${when(message.sentAt)}${message.provider ? ` · ${message.provider}` : ""}`
                          : message.status === "QUEUED" && message.scheduledAt
                            ? `Goes at ${when(message.scheduledAt)}`
                            : ""}
                        {message.lastError ? ` ${message.lastError}` : ""}
                        {message.attempts > 0 && message.status !== "SENT" ? ` · tries ${message.attempts}/3` : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {canAct && message.status === "FAILED" ? (
                        <Button
                          disabled={actMutation.isPending}
                          onClick={() => actMutation.mutate({ message, action: "retry" })}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Send again
                        </Button>
                      ) : null}
                      {canAct && message.status === "QUEUED" ? (
                        <Button
                          disabled={actMutation.isPending}
                          onClick={() => actMutation.mutate({ message, action: "cancel" })}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span>
              {page.total} message{page.total === 1 ? "" : "s"} · page {page.page} of {pages}
            </span>
            <div className="flex gap-2">
              <Button
                disabled={filters.page <= 1}
                onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                size="sm"
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={filters.page >= pages}
                onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                size="sm"
                type="button"
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};

const SmsLog = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const branchId = selected ?? assignedBranches[0]?.id ?? null;

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }
  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };

  return (
    <section className="space-y-6">
      <PageHeader description="Every SMS of the branch: waiting, sent, failed or cancelled." title="SMS log" />
      <div className="w-full max-w-xs">
        <Field id="sms-log-branch" label="Branch">
          <select className={selectClassName} id="sms-log-branch" onChange={(event) => setSelected(event.target.value)} value={branchId}>
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <BranchLog
        accessToken={accessToken}
        branchId={branchId}
        canAct={permissionCodes.includes("communication.create")}
        key={branchId}
        requireCsrf={requireCsrf}
      />
    </section>
  );
};

export { SmsLog };

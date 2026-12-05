"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, Fragment, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type AuditLogFilters,
  type AuditLogRecord,
  actionLabel,
  defaultFilters,
  dhakaTime,
  fieldChanges,
  moduleLabel,
  summary,
} from "../types/audit-log.types";
import { downloadAuditCsv, getAuditLogOptions, listAuditLogs } from "./audit-log-api";

// Audit log viewer, read only (approved 2026-12-01, docs/AUDIT_LOG.md).

type ListMeta = Readonly<{ total: number; totalPages: number }>;

const errorText = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Please try again.";

const Detail = ({ record }: Readonly<{ record: AuditLogRecord }>) => {
  const changes = fieldChanges(record);
  return (
    <div className="space-y-3 bg-muted/30 p-4 text-sm">
      {changes.length > 0 ? (
        <table className="w-full text-left">
          <thead className="text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="py-1 pr-3">Field</th>
              <th className="py-1 pr-3">Before</th>
              <th className="py-1">After</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr className={change.changed ? "bg-amber-100/70 dark:bg-amber-900/30" : undefined} key={change.field}>
                <td className="py-1 pr-3 font-medium">{change.field}</td>
                <td className="whitespace-pre-wrap break-all py-1 pr-3">{change.before}</td>
                <td className="whitespace-pre-wrap break-all py-1">{change.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-muted-foreground">No details were recorded for this action.</p>
      )}
      <dl className="grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
        <div>
          <dt className="inline font-medium">Record: </dt>
          <dd className="inline break-all">
            {record.entityType ?? "—"} {record.entityId ?? ""}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">Outcome: </dt>
          <dd className="inline">{record.outcome}</dd>
        </div>
        <div>
          <dt className="inline font-medium">IP address: </dt>
          <dd className="inline">{record.ipAddress ?? "—"}</dd>
        </div>
        <div>
          <dt className="inline font-medium">Request ID: </dt>
          <dd className="inline break-all">{record.requestId ?? "—"}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="inline font-medium">Browser: </dt>
          <dd className="inline break-all">{record.userAgent ?? "—"}</dd>
        </div>
      </dl>
    </div>
  );
};

const AuditLogViewer = () => {
  const { accessToken, assignedBranches, globalPermissionCodes } = useAuth();
  const [draft, setDraft] = useState<AuditLogFilters>(() => defaultFilters());
  const [filters, setFilters] = useState<AuditLogFilters>(draft);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const organizationWide = globalPermissionCodes.includes("audit-logs.read");

  const optionsQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.auditLogs.options(),
    queryFn: () => getAuditLogOptions(accessToken ?? ""),
  });
  const listQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.auditLogs.list(filters, page),
    queryFn: () => listAuditLogs(filters, page, accessToken ?? ""),
    placeholderData: keepPreviousData,
  });
  // The shown filters as a CSV file (the server allows at most 5,000 rows).
  const exportMutation = useMutation({
    mutationFn: async () => {
      const blob = await downloadAuditCsv(filters, accessToken ?? "");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `audit-log-${filters.from}-to-${filters.to}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    },
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }

  const set = (key: keyof AuditLogFilters) => (value: string) => setDraft((current) => ({ ...current, [key]: value }));
  const apply = (event: FormEvent) => {
    event.preventDefault();
    setFilters(draft);
    setPage(1);
    setOpenId(null);
  };
  const reset = () => {
    const fresh = defaultFilters();
    setDraft(fresh);
    setFilters(fresh);
    setPage(1);
    setOpenId(null);
  };
  const records = listQuery.data?.data ?? [];
  const meta = listQuery.data?.meta as ListMeta | undefined;
  const totalPages = meta?.totalPages ?? 0;
  const options = optionsQuery.data?.data;

  return (
    <section className="space-y-6">
      <PageHeader
        description="Who did what, and when. Records cannot be changed or deleted. Times are Bangladesh time."
        title="Audit log"
      />
      <form className="space-y-4 border border-border bg-card p-4" onSubmit={apply}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="audit-from" label="From">
            <Input id="audit-from" onChange={(event) => set("from")(event.target.value)} type="date" value={draft.from} />
          </Field>
          <Field id="audit-to" label="To">
            <Input id="audit-to" onChange={(event) => set("to")(event.target.value)} type="date" value={draft.to} />
          </Field>
          <Field id="audit-branch" label="Branch">
            <select
              className={selectClassName}
              id="audit-branch"
              onChange={(event) => set("branchId")(event.target.value)}
              value={draft.branchId}
            >
              <option value="">All my branches</option>
              {organizationWide ? <option value="none">Organization (no branch)</option> : null}
              {assignedBranches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="audit-module" label="Module">
            <select
              className={selectClassName}
              id="audit-module"
              onChange={(event) => set("module")(event.target.value)}
              value={draft.module}
            >
              <option value="">All modules</option>
              {(options?.modules ?? []).map((value) => (
                <option key={value} value={value}>
                  {moduleLabel(value)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="audit-actor" label="User">
            <select
              className={selectClassName}
              id="audit-actor"
              onChange={(event) => set("actorId")(event.target.value)}
              value={draft.actorId}
            >
              <option value="">Everyone</option>
              {(options?.actors ?? []).map((actor) => (
                <option key={actor.id} value={actor.id}>
                  {actor.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="audit-action" label="Action">
            <Input
              id="audit-action"
              onChange={(event) => set("action")(event.target.value)}
              placeholder="For example CANCELLED or FEE"
              value={draft.action}
            />
          </Field>
          <Field id="audit-entity" label="Record ID">
            <Input
              id="audit-entity"
              onChange={(event) => set("entityId")(event.target.value)}
              placeholder="Exact ID"
              value={draft.entityId}
            />
          </Field>
          <Field id="audit-request" label="Request ID">
            <Input
              id="audit-request"
              onChange={(event) => set("requestId")(event.target.value)}
              placeholder="Exact ID"
              value={draft.requestId}
            />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={listQuery.isFetching} type="submit">
            Show
          </Button>
          <Button onClick={reset} type="button" variant="outline">
            Last 7 days
          </Button>
          <Button
            disabled={exportMutation.isPending || (meta?.total ?? 0) === 0}
            onClick={() => exportMutation.mutate()}
            type="button"
            variant="outline"
          >
            {exportMutation.isPending ? "Preparing…" : "Download CSV"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Download CSV saves the records shown by the applied filters (up to 5,000), for Excel.
        </p>
      </form>
      {exportMutation.isError ? (
        <ErrorState description={errorText(exportMutation.error)} title="The CSV could not be made" />
      ) : null}

      {listQuery.isPending ? <LoadingState label="Loading audit records" /> : null}
      {listQuery.isError ? <ErrorState description={errorText(listQuery.error)} title="Audit records could not be loaded" /> : null}
      {listQuery.data && records.length === 0 ? (
        <EmptyState description="Try a wider date range or fewer filters." title="No audit records" />
      ) : null}
      {records.length > 0 ? (
        <>
          <p className="text-sm text-muted-foreground">
            {meta?.total ?? records.length} record(s) · page {page} of {Math.max(totalPages, 1)}. Click a row for details.
          </p>
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2">Branch</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {records.map((record) => (
                  <Fragment key={record.id}>
                    <tr
                      aria-expanded={openId === record.id}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => setOpenId(openId === record.id ? null : record.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setOpenId(openId === record.id ? null : record.id);
                        }
                      }}
                      tabIndex={0}
                    >
                      <td className="whitespace-nowrap px-3 py-2">{dhakaTime(record.createdAt)}</td>
                      <td className="px-3 py-2">{record.actorName ?? <span className="text-muted-foreground">System</span>}</td>
                      <td className="px-3 py-2">{record.branchName ?? <span className="text-muted-foreground">Organization</span>}</td>
                      <td className="px-3 py-2">
                        <span className="font-medium">{actionLabel(record.action)}</span>
                        <span className="block text-xs text-muted-foreground">{moduleLabel(record.module)}</span>
                      </td>
                      <td className="max-w-md px-3 py-2 text-muted-foreground">{summary(record)}</td>
                    </tr>
                    {openId === record.id ? (
                      <tr>
                        <td className="p-0" colSpan={5}>
                          <Detail record={record} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 ? (
            <div className="flex items-center gap-2">
              <Button
                disabled={page <= 1 || listQuery.isFetching}
                onClick={() => {
                  setPage(page - 1);
                  setOpenId(null);
                }}
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={page >= totalPages || listQuery.isFetching}
                onClick={() => {
                  setPage(page + 1);
                  setOpenId(null);
                }}
                type="button"
                variant="outline"
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export { AuditLogViewer, Detail as AuditRecordDetail };

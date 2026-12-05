"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { actionLabel, dhakaTime, moduleLabel, summary } from "../types/audit-log.types";
import { AuditRecordDetail } from "./audit-log-viewer";
import { getRecordHistory, type HistoryKind } from "./audit-log-api";

// "Change history" on a student's or employee's page: who did what to the
// record, from the audit log (docs/AUDIT_LOG.md#history). Loaded on request.

type ListMeta = Readonly<{ total: number; totalPages: number }>;

const RecordHistory = ({
  kind,
  id,
  accessToken,
}: Readonly<{ kind: HistoryKind; id: string; accessToken: string }>) => {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const historyQuery = useQuery({
    enabled: open,
    queryKey: queryKeys.auditLogs.history(kind, id, page),
    queryFn: () => getRecordHistory(kind, id, page, accessToken),
    placeholderData: keepPreviousData,
  });
  const records = historyQuery.data?.data ?? [];
  const meta = historyQuery.data?.meta as ListMeta | undefined;
  const totalPages = meta?.totalPages ?? 0;
  const move = (next: number) => {
    setPage(next);
    setOpenId(null);
  };

  return (
    <section className="space-y-3 border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Change history</h3>
        <Button onClick={() => setOpen(!open)} size="sm" type="button" variant="outline">
          {open ? "Hide history" : "Show history"}
        </Button>
      </div>
      {open ? (
        <>
          {historyQuery.isPending ? <LoadingState label="Loading history" /> : null}
          {historyQuery.isError ? (
            <ErrorState
              description={historyQuery.error instanceof ApiError ? historyQuery.error.message : "Please try again."}
              title="History could not be loaded"
            />
          ) : null}
          {historyQuery.data && records.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing has been recorded yet.</p>
          ) : null}
          {records.length > 0 ? (
            <>
              <p className="text-sm text-muted-foreground">
                {meta?.total ?? records.length} record(s), newest first. Times are Bangladesh time. Click a row for
                details.
              </p>
              <div className="overflow-x-auto border border-border">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Time</th>
                      <th className="px-3 py-2">User</th>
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
                          <td className="px-3 py-2">
                            {record.actorName ?? <span className="text-muted-foreground">System</span>}
                          </td>
                          <td className="px-3 py-2">
                            <span className="font-medium">{actionLabel(record.action)}</span>
                            <span className="block text-xs text-muted-foreground">{moduleLabel(record.module)}</span>
                          </td>
                          <td className="max-w-md px-3 py-2 text-muted-foreground">{summary(record)}</td>
                        </tr>
                        {openId === record.id ? (
                          <tr>
                            <td className="p-0" colSpan={4}>
                              <AuditRecordDetail record={record} />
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
                    disabled={page <= 1 || historyQuery.isFetching}
                    onClick={() => move(page - 1)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {page} of {totalPages}
                  </span>
                  <Button
                    disabled={page >= totalPages || historyQuery.isFetching}
                    onClick={() => move(page + 1)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export { RecordHistory };

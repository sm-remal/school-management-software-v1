"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { listSubmitted } from "./payroll-run-api";

// Head Office: every branch's payroll waiting for approval. Choosing one opens
// that branch and month below.
const SubmittedPayrolls = ({
  accessToken,
  onOpen,
}: Readonly<{ accessToken: string; onOpen: (branchId: string, month: string) => void }>) => {
  const submittedQuery = useQuery({
    queryKey: queryKeys.payrollRuns.submitted(),
    queryFn: () => listSubmitted(accessToken),
  });
  const runs = submittedQuery.data?.data ?? [];
  if (submittedQuery.isPending || runs.length === 0) return null;
  return (
    <div className="space-y-2 border border-border bg-card p-4">
      <p className="font-medium">Waiting for Head Office approval ({runs.length})</p>
      <div className="flex flex-wrap gap-2">
        {runs.map((run) => (
          <Button key={run.id} onClick={() => onOpen(run.branchId, run.month)} size="sm" type="button" variant="outline">
            {run.branchName} · {run.month} · net {taka(run.totalNet)}
          </Button>
        ))}
      </div>
    </div>
  );
};

export { SubmittedPayrolls };

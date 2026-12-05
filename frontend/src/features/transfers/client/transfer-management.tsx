"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { CertificateList } from "./certificate-list";
import { IssueTcPanel } from "./issue-tc-panel";
import { TransferLists } from "./transfer-lists";

// Transfers and TCs (client decision 30): issue a TC for a student who leaves,
// move a student to another branch (old branch requests and approves with a TC,
// new branch accepts), and print or cancel TCs.

type Tab = "issue" | "out" | "in" | "certificates";
const tabs: readonly { id: Tab; label: string }[] = [
  { id: "issue", label: "Issue TC" },
  { id: "out", label: "Outgoing transfers" },
  { id: "in", label: "Incoming transfers" },
  { id: "certificates", label: "TCs" },
];

const TransferManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("issue");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;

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
  const props = {
    accessToken,
    requireCsrf,
    branchId,
    can: (code: string) => permissionCodes.includes(code),
    onChanged: async (message: string) => {
      setError(null);
      if (message) setNotice(message);
      await queryClient.invalidateQueries({ queryKey: queryKeys.transfers.all(branchId) });
    },
    onError: (message: string) => {
      setNotice(null);
      setError(message);
    },
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Issue a Transfer Certificate for a student who leaves, or move a student to another branch with a TC. Both branches take part in a transfer."
        title="Transfers & TC"
      />
      <div className="max-w-sm">
        <Field id="transfer-branch" label="Branch">
          <select
            className={selectClassName}
            id="transfer-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setNotice(null);
              setError(null);
            }}
            value={branchId}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {tabs.map((entry) => (
          <Button
            aria-selected={tab === entry.id}
            key={entry.id}
            onClick={() => {
              setTab(entry.id);
              setNotice(null);
              setError(null);
            }}
            role="tab"
            type="button"
            variant={tab === entry.id ? "default" : "outline"}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {tab === "issue" ? <IssueTcPanel key={branchId} {...props} /> : null}
      {tab === "out" ? <TransferLists direction="out" key={`out-${branchId}`} {...props} /> : null}
      {tab === "in" ? <TransferLists direction="in" key={`in-${branchId}`} {...props} /> : null}
      {tab === "certificates" ? <CertificateList key={branchId} {...props} /> : null}
    </section>
  );
};

export { TransferManagement };

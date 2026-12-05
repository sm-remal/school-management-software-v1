"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { StaffCards } from "./staff-cards";
import { StudentCards } from "./student-cards";

// Student and staff ID cards (approved 2026-12-01). The staff tab needs
// employees.read.

type Tab = "students" | "staff";

const IdCardManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("students");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const can = (code: string) => permissionCodes.includes(code);
  const tabs: readonly { id: Tab; label: string }[] = [
    ...(can("students.read") ? [{ id: "students" as const, label: "Students" }] : []),
    ...(can("employees.read") ? [{ id: "staff" as const, label: "Staff" }] : []),
  ];
  const current = tabs.some((entry) => entry.id === tab) ? tab : tabs[0]?.id;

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
    can,
    onChanged: async (message: string) => {
      setError(null);
      setNotice(message || null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.idCards.all(branchId) });
    },
    onError: (message: string) => {
      setNotice(null);
      setError(message);
    },
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Print CR80 ID cards, nine to an A4 sheet with the backs on the next page. Print the backs on the other side of the same sheet."
        title="ID cards"
      />
      <div className="max-w-sm">
        <Field id="id-card-branch" label="Branch">
          <select
            className={selectClassName}
            id="id-card-branch"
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
            aria-selected={current === entry.id}
            key={entry.id}
            onClick={() => {
              setTab(entry.id);
              setNotice(null);
              setError(null);
            }}
            role="tab"
            type="button"
            variant={current === entry.id ? "default" : "outline"}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {current === "students" ? <StudentCards key={branchId} {...props} /> : null}
      {current === "staff" ? <StaffCards key={branchId} {...props} /> : null}
    </section>
  );
};

export { IdCardManagement };

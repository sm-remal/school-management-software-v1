"use client";

import { useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { ApiError } from "@/lib/shared/api-error";
import { ChartPanel } from "./chart-panel";
import { FiscalYearsPanel } from "./fiscal-years-panel";
import { OpeningBalancesPanel } from "./opening-balances-panel";

type Tab = "chart" | "years" | "openings";
const tabs: readonly { id: Tab; label: string }[] = [
  { id: "chart", label: "Chart of accounts" },
  { id: "years", label: "Fiscal years" },
  { id: "openings", label: "Opening balances" },
];

// General accounting, step 9a (Phase 9.1–9.2). Every branch keeps its own
// books, so the page works on one branch at a time. See docs/ACCOUNTING.md.
const AccountingManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("chart");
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
  const can = (code: string) => permissionCodes.includes(code);
  const props = { accessToken, branchId, requireCsrf, can };

  return (
    <section className="space-y-6">
      <PageHeader
        description="The chart of accounts, fiscal years and opening balances. Each branch keeps its own books."
        title="Accounts"
      />
      <div className="w-full max-w-xs">
        <Field id="accounting-branch" label="Branch">
          <select
            className={selectClassName}
            id="accounting-branch"
            onChange={(event) => setSelected(event.target.value)}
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
        {tabs.map((item) => (
          <Button
            aria-selected={tab === item.id}
            key={item.id}
            onClick={() => setTab(item.id)}
            role="tab"
            type="button"
            variant={tab === item.id ? "default" : "outline"}
          >
            {item.label}
          </Button>
        ))}
      </div>
      {tab === "chart" ? <ChartPanel key={branchId} {...props} /> : null}
      {tab === "years" ? <FiscalYearsPanel key={branchId} {...props} /> : null}
      {tab === "openings" ? <OpeningBalancesPanel key={branchId} {...props} /> : null}
    </section>
  );
};

export { AccountingManagement };

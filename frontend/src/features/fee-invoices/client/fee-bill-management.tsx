"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { BillListPanel } from "./bill-list-panel";
import { MonthlyBillingPanel, OneTimeBillingPanel } from "./billing-panels";
import { getBillSetup } from "./fee-invoice-api";

type Tab = "bills" | "monthly" | "one-time";

// Student bills (Phase 8 step 3).
const FeeBillManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("bills");
  const can = (code: string) => permissionCodes.includes(code);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;

  const setupQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.feeInvoices.setup(branchId ?? ""),
    queryFn: () => getBillSetup(branchId ?? "", accessToken ?? ""),
  });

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

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "bills", label: "Bills", show: true },
    { id: "monthly", label: "Monthly bills", show: can("fees.create") },
    { id: "one-time", label: "One-time bills", show: can("fees.create") },
  ];

  const renderBody = () => {
    if (setupQuery.isPending) return <LoadingState label="Loading" />;
    if (setupQuery.isError) {
      return <ErrorState description={feeMessage(setupQuery.error, "Please try again.")} title="Bills could not be loaded" />;
    }
    const setup = setupQuery.data.data;
    const props = { accessToken, branchId, setup, requireCsrf };
    if (tab === "monthly") return <MonthlyBillingPanel key={branchId} {...props} />;
    if (tab === "one-time") return <OneTimeBillingPanel key={branchId} {...props} />;
    return <BillListPanel can={can} key={branchId} {...props} />;
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Monthly and one-time bills of students, from the fee list less approved discounts. Monthly bills are due on the 10th."
        title="Fee bills"
      />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full max-w-xs">
          <Field id="bills-branch" label="Branch">
            <select
              className={selectClassName}
              id="bills-branch"
              onChange={(event) => setSelectedBranchId(event.target.value)}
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
        {setupQuery.data ? (
          <p className="text-sm text-muted-foreground">Academic year {setupQuery.data.data.academicYear.name}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {tabs
          .filter((item) => item.show)
          .map((item) => (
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
      {renderBody()}
    </section>
  );
};

export { FeeBillManagement };

"use client";

import { useState } from "react";
import { EmptyState, ErrorState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { Field, selectClassName } from "@/features/fees/client/fee-shared";
import { ApiError } from "@/lib/shared/api-error";
import { CollectPanel } from "./collect-panel";
import { PaymentsPanel } from "./payments-panel";

type Tab = "collect" | "payments";

// Payments and receipts (Phase 8 step 4).
const FeePaymentManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const can = (code: string) => permissionCodes.includes(code);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(can("fees.create") ? "collect" : "payments");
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
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "collect", label: "Receive money", show: can("fees.create") },
    { id: "payments", label: "Payments", show: true },
  ];

  return (
    <section className="space-y-6">
      <PageHeader
        description="Take fee payments against the bills, print money receipts, add a late fine by hand, and reverse or refund a receipt."
        title="Fee collection"
      />
      <div className="w-full max-w-xs">
        <Field id="collect-branch" label="Branch">
          <select
            className={selectClassName}
            id="collect-branch"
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
      {tab === "collect" ? (
        <CollectPanel accessToken={accessToken} branchId={branchId} can={can} key={branchId} requireCsrf={requireCsrf} />
      ) : (
        <PaymentsPanel accessToken={accessToken} branchId={branchId} can={can} key={branchId} requireCsrf={requireCsrf} />
      )}
    </section>
  );
};

export { FeePaymentManagement };

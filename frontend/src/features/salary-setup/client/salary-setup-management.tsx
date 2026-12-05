"use client";

import { useState } from "react";
import { ErrorState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { ApiError } from "@/lib/shared/api-error";
import { PayScalesPanel } from "./pay-scales-panel";
import { SalaryComponentsPanel } from "./salary-components-panel";

type Tab = "scales" | "components";
const tabs: readonly { id: Tab; label: string }[] = [
  { id: "scales", label: "Pay scales" },
  { id: "components", label: "Components" },
];

// Salary setup (Payroll step 1). Organization-wide: no branch to choose.
const SalarySetupManagement = () => {
  const { accessToken, csrfToken, permissionCodes } = useAuth();
  const [tab, setTab] = useState<Tab>("scales");

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const can = (code: string) => permissionCodes.includes(code);
  const props = { accessToken, requireCsrf, can };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Salary components and pay scales. The same setup applies to every branch."
        title="Salary setup"
      />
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
      {tab === "scales" ? <PayScalesPanel {...props} /> : <SalaryComponentsPanel {...props} />}
    </section>
  );
};

export { SalarySetupManagement };

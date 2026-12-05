"use client";

import { useState } from "react";
import { ErrorState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { ApiError } from "@/lib/shared/api-error";
import { FeeHeadsPanel } from "./fee-heads-panel";
import { FeeListPanel } from "./fee-list-panel";

type Tab = "list" | "heads";
const tabs: readonly { id: Tab; label: string }[] = [
  { id: "list", label: "Fee list" },
  { id: "heads", label: "Fee heads" },
];

// Fee setup (Phase 8 step 1). Organization-wide: no branch to choose.
const FeeManagement = () => {
  const { accessToken, csrfToken, permissionCodes } = useAuth();
  const [tab, setTab] = useState<Tab>("list");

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
        description="Fee heads and the amount of each fee for each class. The same list applies to every branch."
        title="Fee setup"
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
      {tab === "list" ? <FeeListPanel {...props} /> : <FeeHeadsPanel {...props} />}
    </section>
  );
};

export { FeeManagement };

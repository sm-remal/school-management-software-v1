import { apiClient } from "@/lib/client/api-client";
import type { DashboardSummary } from "../types/dashboard.types";

const ALL_BRANCHES = "all";

// branchId "all" asks for the organization-wide view.
const getDashboardSummary = (branchId: string, token: string) =>
  apiClient.get<DashboardSummary>(
    branchId === ALL_BRANCHES
      ? "/dashboard/summary"
      : `/dashboard/summary?branchId=${encodeURIComponent(branchId)}`,
    { headers: { authorization: `Bearer ${token}` } },
  );

export { ALL_BRANCHES, getDashboardSummary };

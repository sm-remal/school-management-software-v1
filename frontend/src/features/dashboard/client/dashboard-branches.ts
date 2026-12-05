import type { AssignedBranch } from "@/features/auth/types/auth.types";
import { ALL_BRANCHES } from "./dashboard-api";

type DashboardBranchOption = Readonly<{ value: string; label: string }>;

// "All branches" is offered only with organization-wide dashboard access;
// the server enforces the same rule.
const dashboardBranchOptions = (
  assignedBranches: readonly AssignedBranch[],
  globalPermissionCodes: readonly string[],
): DashboardBranchOption[] => [
  ...(globalPermissionCodes.includes("dashboard.read") ? [{ value: ALL_BRANCHES, label: "All branches" }] : []),
  ...assignedBranches.map((branch) => ({ value: branch.id, label: branch.name })),
];

// Head Office users start on the organization-wide view; everyone else on
// their default (or first) branch.
const defaultDashboardBranch = (
  assignedBranches: readonly AssignedBranch[],
  globalPermissionCodes: readonly string[],
): string | null => {
  if (globalPermissionCodes.includes("dashboard.read")) return ALL_BRANCHES;
  return (assignedBranches.find((branch) => branch.isDefault) ?? assignedBranches[0])?.id ?? null;
};

export { dashboardBranchOptions, defaultDashboardBranch };
export type { DashboardBranchOption };

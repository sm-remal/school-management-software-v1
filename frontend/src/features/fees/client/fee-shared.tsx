import type { ReactNode } from "react";
import { ApiError } from "@/lib/shared/api-error";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

// The error text to show. A 422 with a list of problems shows the list.
const feeMessage = (error: unknown, fallback: string): string => {
  if (!(error instanceof ApiError)) return fallback;
  if (error.code === "GLOBAL_BRANCH_SCOPE_REQUIRED") {
    return "Only a user with access to all branches can change fees, because the fee list is the same for every branch.";
  }
  const details = error.details;
  if (Array.isArray(details) && details.length > 0 && details.every((entry) => typeof entry === "string")) {
    return `${error.message}: ${details.join(" ")}`;
  }
  return error.message;
};

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

// Permissions are UX hints only; the server checks fees.* on every request.
type FeePanelProps = Readonly<{
  accessToken: string;
  requireCsrf: () => string;
  can: (code: string) => boolean;
}>;

export { Field, feeMessage, selectClassName };
export type { FeePanelProps };

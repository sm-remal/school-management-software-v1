import { ApiError } from "@/lib/shared/api-error";

// The error text to show. A 422 with a list of problems shows the list.
const accountingMessage = (error: unknown, fallback: string): string => {
  if (!(error instanceof ApiError)) return fallback;
  const details = error.details;
  if (Array.isArray(details) && details.length > 0 && details.every((entry) => typeof entry === "string")) {
    return `${error.message}: ${details.join(" ")}`;
  }
  return error.message;
};

// Permissions are UX hints only; the server checks accounting.* and the
// branch on every request.
type AccountingPanelProps = Readonly<{
  accessToken: string;
  branchId: string;
  requireCsrf: () => string;
  can: (code: string) => boolean;
}>;

const today = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

export { accountingMessage, today };
export type { AccountingPanelProps };

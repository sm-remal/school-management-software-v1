"use client";

import type { ReactNode } from "react";
import { ApiError } from "@/lib/shared/api-error";

// Small pieces shared by the exam setup panels.

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

// What every panel needs to call the API. Permissions are UX hints only; the
// server checks exams.* for the branch on every request.
type PanelSession = Readonly<{
  branchId: string;
  academicYearId: string;
  accessToken: string;
  requireCsrf: () => string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}>;

export { Field, messageOf, selectClassName };
export type { PanelSession };

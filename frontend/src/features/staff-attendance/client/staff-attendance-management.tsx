"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { employeeTypeLabels } from "../types/staff-attendance.types";
import { getStaffAttendanceSheet, getStaffMonthlySummary } from "./staff-attendance-api";
import { StaffAttendanceSheetEditor } from "./staff-attendance-sheet";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "Attendance could not be loaded. Please try again.";

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

type View = "daily" | "monthly";

const StaffAttendanceManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const today = dhakaToday();
  const [view, setView] = useState<View>("daily");
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;
  const canCreate = permissionCodes.includes("staff-attendance.create");
  const canUpdate = permissionCodes.includes("staff-attendance.update");

  const sheetKey = queryKeys.staffAttendance.sheet(branchId ?? "", date);
  const sheetQuery = useQuery({
    enabled: ready && view === "daily" && date !== "",
    queryKey: sheetKey,
    queryFn: () => getStaffAttendanceSheet(branchId ?? "", date, accessToken ?? ""),
  });
  const monthlyQuery = useQuery({
    enabled: ready && view === "monthly" && month !== "",
    queryKey: queryKeys.staffAttendance.monthly(branchId ?? "", month),
    queryFn: () => getStaffMonthlySummary(branchId ?? "", month, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const renderDaily = (): ReactNode => {
    if (sheetQuery.isPending) return <LoadingState label="Loading employees" />;
    if (sheetQuery.isError) return <ErrorState description={messageOf(sheetQuery.error)} title="Attendance could not be loaded" />;
    const sheet = sheetQuery.data.data;
    if (sheet.employees.length === 0) {
      return (
        <EmptyState
          description="No active employees work in this branch on this date. Add them on the Employees page."
          title="No employees"
        />
      );
    }
    return (
      <StaffAttendanceSheetEditor
        accessToken={accessToken}
        branchId={branchId ?? ""}
        canCreate={canCreate}
        canUpdate={canUpdate}
        key={`${branchId}-${sheet.date}-${sheetQuery.dataUpdatedAt}`}
        onSaved={(saved) => {
          queryClient.setQueryData(sheetKey, { success: true, message: "", data: saved });
          void queryClient.invalidateQueries({ queryKey: queryKeys.staffAttendance.all(branchId ?? "") });
        }}
        requireCsrf={requireCsrf}
        sheet={sheet}
      />
    );
  };

  const renderMonthly = (): ReactNode => {
    if (monthlyQuery.isPending) return <LoadingState label="Loading summary" />;
    if (monthlyQuery.isError) return <ErrorState description={messageOf(monthlyQuery.error)} title="Summary could not be loaded" />;
    const summary = monthlyQuery.data.data;
    if (summary.employees.length === 0) {
      return <EmptyState description="No employees worked in this branch during the month." title="No employees" />;
    }
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {summary.from} to {summary.to} · working days: teachers {summary.workingDays.teachers}, staff{" "}
          {summary.workingDays.staff} (Fridays and holidays excluded). &ldquo;Not marked&rdquo; counts working days with no record.
        </p>
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-3">Employee</th>
                <th className="px-3 py-3 text-right">Working days</th>
                <th className="px-3 py-3 text-right">Present</th>
                <th className="px-3 py-3 text-right">Late</th>
                <th className="px-3 py-3 text-right">Absent</th>
                <th className="px-3 py-3 text-right">Leave</th>
                <th className="px-3 py-3 text-right">On approved leave</th>
                <th className="px-3 py-3 text-right">Not marked</th>
                <th className="px-3 py-3 text-right">Unpaid leave</th>
                <th className="px-3 py-3 text-right">Holiday worked</th>
                <th className="px-3 py-3 text-right">Late minutes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {summary.employees.map((row) => (
                <tr key={row.employeeId}>
                  <td className="px-3 py-2">
                    <span className="block font-medium">{row.fullName}</span>
                    <span className="text-xs text-muted-foreground">
                      {row.employeeNo} · {employeeTypeLabels[row.employeeType]}
                      {row.designation ? ` · ${row.designation}` : ""}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">{row.workingDays}</td>
                  <td className="px-3 py-2 text-right">{row.present}</td>
                  <td className="px-3 py-2 text-right">{row.late}</td>
                  <td className="px-3 py-2 text-right">{row.absent}</td>
                  <td className="px-3 py-2 text-right">{row.leave}</td>
                  <td className="px-3 py-2 text-right">{row.onApprovedLeave}</td>
                  <td className="px-3 py-2 text-right">{row.unmarked}</td>
                  <td className="px-3 py-2 text-right">{row.unpaidLeaveDays}</td>
                  <td className="px-3 py-2 text-right">{row.holidayWorked}</td>
                  <td className="px-3 py-2 text-right">{row.lateMinutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Daily attendance for teachers and staff, with a monthly summary for payroll."
        title="Staff attendance"
      />
      <div className="flex gap-2" role="tablist">
        {(["daily", "monthly"] as const).map((option) => (
          <Button
            aria-selected={view === option}
            key={option}
            onClick={() => setView(option)}
            role="tab"
            type="button"
            variant={view === option ? "default" : "outline"}
          >
            {option === "daily" ? "Daily sheet" : "Monthly summary"}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Field id="staff-attendance-branch" label="Branch">
          <select
            className={selectClassName}
            id="staff-attendance-branch"
            onChange={(event) => setSelectedBranchId(event.target.value)}
            value={branchId ?? ""}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
        {view === "daily" ? (
          <Field id="staff-attendance-date" label="Date">
            <Input
              className="h-10"
              id="staff-attendance-date"
              max={today}
              onChange={(event) => setDate(event.target.value)}
              type="date"
              value={date}
            />
          </Field>
        ) : (
          <Field id="staff-attendance-month" label="Month">
            <Input
              className="h-10"
              id="staff-attendance-month"
              max={today.slice(0, 7)}
              onChange={(event) => setMonth(event.target.value)}
              type="month"
              value={month}
            />
          </Field>
        )}
      </div>
      {view === "daily" ? renderDaily() : renderMonthly()}
    </section>
  );
};

export { StaffAttendanceManagement };

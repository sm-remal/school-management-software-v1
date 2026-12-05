"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { EmployeePayslips } from "@/features/employee-salaries/client/employee-payslips";
import { getOverview } from "@/features/employee-salaries/client/employee-salary-api";
import { getRun } from "@/features/payroll-runs/client/payroll-run-api";
import { paidText, payslipsHtml, previousMonth } from "@/features/payroll-runs/types/payroll-run.types";
import { printReport } from "@/features/results/client/result-report-panel";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";

// Payslips (Payroll step 6): a month's payslips of a branch, or one employee's
// payslips over the months. Only approved payrolls have payslips.

type Mode = "month" | "employee";

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const PayslipManagement = () => {
  const { accessToken, assignedBranches } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("month");
  const [month, setMonth] = useState(() => previousMonth(dhakaToday()));
  const [employeeId, setEmployeeId] = useState("");
  const [search, setSearch] = useState("");
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const validMonth = /^\d{4}-\d{2}$/.test(month);

  const monthQuery = useQuery({
    enabled: Boolean(branchId && accessToken && validMonth && mode === "month"),
    queryKey: queryKeys.payrollRuns.month(branchId ?? "", month),
    queryFn: () => getRun(branchId ?? "", month, accessToken ?? ""),
  });
  const employeesQuery = useQuery({
    enabled: Boolean(branchId && accessToken && mode === "employee"),
    queryKey: queryKeys.employeeSalaries.overview(branchId ?? "", dhakaToday()),
    queryFn: () => getOverview(branchId ?? "", dhakaToday(), accessToken ?? ""),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const detail = monthQuery.data?.data;
  const approved = detail?.run && ["APPROVED", "FINALIZED", "PAID"].includes(detail.run.status);
  const text = search.trim().toLowerCase();
  const employees = (employeesQuery.data?.data.rows ?? []).filter(
    (row) =>
      !text ||
      [row.employee.employeeNo, row.employee.fullName].some((value) => value.toLowerCase().includes(text)),
  );

  return (
    <section className="space-y-6">
      <PageHeader description="Print payslips from approved payrolls: a whole month, or one employee's months." title="Payslips" />
      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {(
          [
            ["month", "By month"],
            ["employee", "By employee"],
          ] as const
        ).map(([id, label]) => (
          <Button
            aria-selected={mode === id}
            key={id}
            onClick={() => setMode(id)}
            role="tab"
            type="button"
            variant={mode === id ? "default" : "outline"}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="payslip-branch" label="Branch">
          <select
            className={selectClassName}
            id="payslip-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setEmployeeId("");
            }}
            value={branchId}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
        {mode === "month" ? (
          <Field id="payslip-month" label="Month">
            <Input id="payslip-month" onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
          </Field>
        ) : (
          <>
            <Field id="payslip-search" label="Search">
              <Input
                id="payslip-search"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Employee no. or name"
                value={search}
              />
            </Field>
            <Field id="payslip-employee" label="Employee">
              <select
                className={selectClassName}
                id="payslip-employee"
                onChange={(event) => setEmployeeId(event.target.value)}
                value={employeeId}
              >
                <option value="">Choose</option>
                {employees.map((row) => (
                  <option key={row.employee.id} value={row.employee.id}>
                    {row.employee.employeeNo} · {row.employee.fullName}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>

      {mode === "month" ? (
        <>
          {validMonth && monthQuery.isPending ? <LoadingState label="Loading payslips" /> : null}
          {monthQuery.isError ? (
            <ErrorState description={salaryMessage(monthQuery.error, "Please try again.")} title="Payslips could not be loaded" />
          ) : null}
          {detail && !approved ? (
            <EmptyState
              description={
                detail.run
                  ? "This month's payroll is not approved yet; payslips come after Head Office approves it."
                  : "There is no payroll for this month."
              }
              title="No payslips"
            />
          ) : null}
          {detail && approved ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">{detail.items.length} payslip(s) for {detail.month}</p>
                <Button
                  onClick={() => printReport(payslipsHtml(detail.heading, detail.month, detail.items))}
                  type="button"
                  variant="outline"
                >
                  Print all payslips
                </Button>
              </div>
              <div className="overflow-x-auto border border-border bg-card">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Employee</th>
                      <th className="px-3 py-2">Post</th>
                      <th className="px-3 py-2 text-right">Net</th>
                      <th className="px-3 py-2">Paid</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2">
                          {item.employee.fullName}
                          <span className="block text-xs text-muted-foreground">{item.employee.employeeNo}</span>
                        </td>
                        <td className="px-3 py-2">{item.employee.designationName ?? "—"}</td>
                        <td className="px-3 py-2 text-right font-medium">{taka(item.netSalary)}</td>
                        <td className="px-3 py-2">{paidText(item) || "Not paid"}</td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            onClick={() => printReport(payslipsHtml(detail.heading, detail.month, [item]))}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Print
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <>
          {employeesQuery.isPending ? <LoadingState label="Loading employees" /> : null}
          {employeeId ? (
            <EmployeePayslips accessToken={accessToken} branchId={branchId} employeeId={employeeId} key={employeeId} />
          ) : (
            <p className="text-sm text-muted-foreground">Choose an employee to see their payslips.</p>
          )}
        </>
      )}
    </section>
  );
};

export { PayslipManagement };

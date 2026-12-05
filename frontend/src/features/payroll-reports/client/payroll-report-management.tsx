"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { getOverview } from "@/features/employee-salaries/client/employee-salary-api";
import { previousMonth } from "@/features/payroll-runs/types/payroll-run.types";
import { printReport, ReportTable } from "@/features/results/client/result-report-panel";
import { reportCsv, reportHtml } from "@/features/results/types/result-report.types";
import { listComponents } from "@/features/salary-setup/client/salary-setup-api";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { getPayrollReport, type PayrollReport, type ReportRequest } from "./payroll-report-api";

// Payroll reports (Payroll step 7). They read approved payrolls and salary
// payments; each one shows on screen and can be saved as CSV or printed.

type Tab = "monthly" | "yearly" | "component" | "employee" | "payments" | "advances" | "all";

const tabs: readonly { id: Tab; label: string; global?: boolean }[] = [
  { id: "monthly", label: "Monthly summary" },
  { id: "yearly", label: "Salary register" },
  { id: "component", label: "Component register" },
  { id: "employee", label: "Employee statement" },
  { id: "payments", label: "Payments" },
  { id: "advances", label: "Advances" },
  { id: "all", label: "All branches", global: true },
];

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const ReportView = ({ report }: Readonly<{ report: PayrollReport }>) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm">{report.summary}</p>
      {report.tables.length > 0 ? (
        <div className="flex gap-2">
          <Button
            onClick={() =>
              saveBlob(new Blob([reportCsv(report.heading, report.tables)], { type: "text/csv;charset=utf-8" }), report.fileName)
            }
            type="button"
            variant="outline"
          >
            Download CSV (Excel)
          </Button>
          <Button
            onClick={() => printReport(reportHtml(report.heading, report.tables, report.signatures))}
            type="button"
            variant="outline"
          >
            Print
          </Button>
        </div>
      ) : null}
    </div>
    {report.tables.map((table) => (
      <div className="space-y-1" key={table.title}>
        <ReportTable table={table} />
        {table.note ? <p className="text-xs text-muted-foreground">{table.note}</p> : null}
      </div>
    ))}
  </div>
);

const PayrollReportManagement = () => {
  const { accessToken, assignedBranches, globalPermissionCodes } = useAuth();
  const today = dhakaToday();
  const [tab, setTab] = useState<Tab>("monthly");
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [month, setMonth] = useState(() => previousMonth(today));
  const [year, setYear] = useState(today.slice(0, 4));
  const [component, setComponent] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const allowAll = globalPermissionCodes.includes("payroll.read");

  const componentsQuery = useQuery({
    enabled: Boolean(accessToken && tab === "component"),
    queryKey: queryKeys.salarySetup.components(),
    queryFn: () => listComponents(accessToken ?? ""),
  });
  const employeesQuery = useQuery({
    enabled: Boolean(accessToken && branchId && tab === "employee"),
    queryKey: queryKeys.employeeSalaries.overview(branchId ?? "", today),
    queryFn: () => getOverview(branchId ?? "", today, accessToken ?? ""),
  });

  const validYear = /^\d{4}$/.test(year);
  const validMonth = /^\d{4}-\d{2}$/.test(month);
  const request: ReportRequest | null = (() => {
    if (tab === "all") return validMonth ? { kind: "all", month } : null;
    if (!branchId) return null;
    switch (tab) {
      case "monthly":
        return validMonth ? { kind: "monthly", branchId, month } : null;
      case "yearly":
        return validYear ? { kind: "yearly", branchId, year } : null;
      case "component":
        return validYear && component ? { kind: "component", branchId, year, component } : null;
      case "employee":
        return validYear && employeeId ? { kind: "employee", branchId, year, employeeId } : null;
      case "payments":
        return from && to ? { kind: "payments", branchId, from, to } : null;
      case "advances":
        return validYear ? { kind: "advances", branchId, year } : null;
    }
  })();

  const reportQuery = useQuery({
    enabled: Boolean(accessToken && request),
    queryKey: queryKeys.payrollReports.report(JSON.stringify(request)),
    queryFn: () => getPayrollReport(request as ReportRequest, accessToken ?? ""),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  return (
    <section className="space-y-6">
      <PageHeader
        description="Reports from approved payrolls and salary payments. Download as CSV (opens in Excel) or print."
        title="Payroll reports"
      />
      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
        {tabs
          .filter((entry) => !entry.global || allowAll)
          .map((entry) => (
            <Button
              aria-selected={tab === entry.id}
              key={entry.id}
              onClick={() => setTab(entry.id)}
              role="tab"
              type="button"
              variant={tab === entry.id ? "default" : "outline"}
            >
              {entry.label}
            </Button>
          ))}
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {tab === "all" ? null : (
          <Field id="payroll-report-branch" label="Branch">
            <select
              className={selectClassName}
              id="payroll-report-branch"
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
        )}
        {tab === "monthly" || tab === "all" ? (
          <Field id="payroll-report-month" label="Month">
            <Input id="payroll-report-month" onChange={(event) => setMonth(event.target.value)} type="month" value={month} />
          </Field>
        ) : null}
        {tab === "yearly" || tab === "component" || tab === "employee" || tab === "advances" ? (
          <Field id="payroll-report-year" label={tab === "advances" ? "Advances given in" : "Year"}>
            <Input
              id="payroll-report-year"
              inputMode="numeric"
              maxLength={4}
              onChange={(event) => setYear(event.target.value)}
              value={year}
            />
          </Field>
        ) : null}
        {tab === "component" ? (
          <Field id="payroll-report-component" label="Component">
            <select
              className={selectClassName}
              id="payroll-report-component"
              onChange={(event) => setComponent(event.target.value)}
              value={component}
            >
              <option value="">Choose</option>
              {(componentsQuery.data?.data ?? []).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
              <option value="ABSENCE">Absence deduction</option>
              <option value="ADVANCE">Advance instalments</option>
            </select>
          </Field>
        ) : null}
        {tab === "employee" ? (
          <Field id="payroll-report-employee" label="Employee">
            <select
              className={selectClassName}
              id="payroll-report-employee"
              onChange={(event) => setEmployeeId(event.target.value)}
              value={employeeId}
            >
              <option value="">Choose</option>
              {(employeesQuery.data?.data.rows ?? []).map((row) => (
                <option key={row.employee.id} value={row.employee.id}>
                  {row.employee.employeeNo} · {row.employee.fullName}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {tab === "payments" ? (
          <>
            <Field id="payroll-report-from" label="Paid from">
              <Input id="payroll-report-from" onChange={(event) => setFrom(event.target.value)} type="date" value={from} />
            </Field>
            <Field id="payroll-report-to" label="Paid to">
              <Input id="payroll-report-to" onChange={(event) => setTo(event.target.value)} type="date" value={to} />
            </Field>
          </>
        ) : null}
      </div>

      {!request ? (
        <p className="text-sm text-muted-foreground">
          {tab === "component" ? "Choose a component." : tab === "employee" ? "Choose an employee." : "Fill in the choices above."}
        </p>
      ) : null}
      {request && reportQuery.isPending ? <LoadingState label="Loading the report" /> : null}
      {reportQuery.isError ? (
        <ErrorState description={salaryMessage(reportQuery.error, "Please try again.")} title="The report could not be loaded" />
      ) : null}
      {request && reportQuery.data ? <ReportView report={reportQuery.data.data} /> : null}
    </section>
  );
};

export { PayrollReportManagement };

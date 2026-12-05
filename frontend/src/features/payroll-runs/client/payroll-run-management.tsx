"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { printReport } from "@/features/results/client/result-report-panel";
import { reportCsv, reportHtml } from "@/features/results/types/result-report.types";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  deductionsOf,
  isOpen,
  previousMonth,
  type RunDetail,
  salarySheetTable,
  statusLabels,
} from "../types/payroll-run.types";
import { PayrollApprovalPanel } from "./payroll-approval-panel";
import { PayrollItemPanel } from "./payroll-item-panel";
import { calculateRun, deleteRun, getRun, listRuns } from "./payroll-run-api";
import { SalaryPaymentPanel } from "./salary-payment-panel";
import { SubmittedPayrolls } from "./submitted-payrolls";

// Monthly payroll (Payroll steps 4–5): calculate a branch's month, see each
// employee's pay, print or download the salary sheet; the branch submits it and
// Head Office approves or returns it.

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const signatures = ["Prepared by", "Branch admin", "Head Office"] as const;

const PayrollRunManagement = () => {
  const { accessToken, assignedBranches, csrfToken, globalPermissionCodes, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [month, setMonth] = useState(() => previousMonth(dhakaToday()));
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const validMonth = /^\d{4}-\d{2}$/.test(month);

  const runsQuery = useQuery({
    enabled: Boolean(branchId && accessToken),
    queryKey: queryKeys.payrollRuns.list(branchId ?? ""),
    queryFn: () => listRuns(branchId ?? "", accessToken ?? ""),
  });
  const detailQuery = useQuery({
    enabled: Boolean(branchId && accessToken && validMonth),
    queryKey: queryKeys.payrollRuns.month(branchId ?? "", month),
    queryFn: () => getRun(branchId ?? "", month, accessToken ?? ""),
  });

  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.payrollRuns.all(branchId ?? "") });
  const calculateMutation = useMutation({
    mutationFn: () => calculateRun(branchId ?? "", month, accessToken ?? "", requireCsrf()),
    onSuccess: async (response) => {
      setError(null);
      setNotice(
        `Calculated: ${response.data.run?.employeeCount ?? 0} employee(s), net ${taka(response.data.run?.totalNet ?? 0)} taka.`,
      );
      await refresh();
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The payroll could not be calculated.")),
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteRun(branchId ?? "", month, accessToken ?? "", requireCsrf()),
    onSuccess: async () => {
      setError(null);
      setOpenId(null);
      setNotice(`The payroll for ${month} was deleted.`);
      await refresh();
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The payroll could not be deleted.")),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }
  const editable = permissionCodes.includes("payroll.update");
  // Head Office: payroll.approve with access to all branches.
  const canApprove = globalPermissionCodes.includes("payroll.approve");

  const renderDetail = (detail: RunDetail) => {
    const { run } = detail;
    const open = isOpen(run);
    const busy = calculateMutation.isPending || deleteMutation.isPending;
    const sheet = salarySheetTable(detail);
    const openItem = detail.items.find((item) => item.id === openId) ?? null;
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {run ? (
            <p className="text-sm">
              <span className="font-medium">{statusLabels[run.status]}</span> · {run.employeeCount} employee(s) · gross{" "}
              {taka(run.totalGross)} · deductions {taka(run.totalDeduction)} ·{" "}
              <span className="font-medium">net {taka(run.totalNet)}</span>
              {run.calculatedAt
                ? ` · calculated ${run.calculatedAt.slice(0, 16).replace("T", " ")}${run.calculatedByName ? ` by ${run.calculatedByName}` : ""}`
                : ""}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No payroll for {detail.month} yet.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && open && detail.ended ? (
            <Button
              disabled={busy}
              onClick={() => {
                setNotice(null);
                calculateMutation.mutate();
              }}
              type="button"
            >
              {run ? "Recalculate" : "Calculate"}
            </Button>
          ) : null}
          {editable && run && open ? (
            <ConfirmActionButton disabled={busy} onConfirm={() => deleteMutation.mutate()} type="button" variant="destructive">
              Delete payroll
            </ConfirmActionButton>
          ) : null}
          {detail.items.length > 0 ? (
            <>
              <Button
                onClick={() =>
                  saveBlob(
                    new Blob([reportCsv(detail.heading, [sheet])], { type: "text/csv;charset=utf-8" }),
                    `salary-sheet-${detail.month}.csv`,
                  )
                }
                type="button"
                variant="outline"
              >
                Download CSV
              </Button>
              <Button onClick={() => printReport(reportHtml(detail.heading, [sheet], signatures))} type="button" variant="outline">
                Print salary sheet
              </Button>
            </>
          ) : null}
        </div>
        {run ? (
          <PayrollApprovalPanel
            accessToken={accessToken}
            branchId={branchId}
            key={`${run.id}:${run.status}`}
            month={detail.month}
            onDone={async (message) => {
              setError(null);
              setNotice(message);
              await refresh();
              await queryClient.invalidateQueries({ queryKey: queryKeys.payrollRuns.submitted() });
            }}
            requireCsrf={requireCsrf}
            rights={{ update: editable, approve: canApprove }}
            run={run}
          />
        ) : null}
        {!detail.ended ? (
          <p className="text-sm text-muted-foreground">
            {detail.month} has not ended yet. A payroll is made after the month, with its full attendance.
          </p>
        ) : null}
        {run && !open ? (
          <p className="text-sm text-muted-foreground">This payroll is {statusLabels[run.status].toLowerCase()}; it cannot change.</p>
        ) : null}
        {detail.withoutSalary.length > 0 ? (
          <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Left out for having no salary in this month:{" "}
            {detail.withoutSalary.map((employee) => `${employee.fullName} (${employee.employeeNo})`).join(", ")}. Give them a
            pay scale on Employee salaries, then recalculate.
          </p>
        ) : null}

        {detail.items.length > 0 ? (
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2 text-right">Days</th>
                  <th className="px-3 py-2 text-right">Absence days</th>
                  <th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">PF & other</th>
                  <th className="px-3 py-2 text-right">Absence</th>
                  <th className="px-3 py-2 text-right">Advance</th>
                  <th className="px-3 py-2 text-right">Net</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {detail.items.map((item) => {
                  const deductions = deductionsOf(item);
                  const warnings = item.snapshot.warnings.length;
                  return (
                    <tr key={item.id}>
                      <td className="px-3 py-2">
                        <span className="font-medium">{item.employee.fullName}</span>
                        <span className="block text-xs text-muted-foreground">
                          {item.employee.employeeNo} · {item.employee.designationName ?? "—"}
                        </span>
                        {warnings > 0 ? (
                          <span className="block text-xs text-amber-700">{warnings} warning(s)</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right">{item.snapshot.employed.days}</td>
                      <td className="px-3 py-2 text-right">{item.snapshot.absence.days}</td>
                      <td className="px-3 py-2 text-right">{taka(item.grossSalary)}</td>
                      <td className="px-3 py-2 text-right">{taka(deductions.components)}</td>
                      <td className="px-3 py-2 text-right">{taka(deductions.absence)}</td>
                      <td className="px-3 py-2 text-right">{taka(deductions.advance)}</td>
                      <td className="px-3 py-2 text-right font-medium">{taka(item.netSalary)}</td>
                      <td className="px-3 py-2 text-right">
                        <Button
                          onClick={() => setOpenId(openId === item.id ? null : item.id)}
                          size="sm"
                          type="button"
                          variant={openId === item.id ? "default" : "outline"}
                        >
                          {openId === item.id ? "Opened" : "Open"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
        {openItem ? <PayrollItemPanel item={openItem} key={openItem.id} onClose={() => setOpenId(null)} /> : null}
        {run && (run.status === "APPROVED" || run.status === "FINALIZED" || run.status === "PAID") ? (
          <SalaryPaymentPanel
            accessToken={accessToken}
            branchId={branchId}
            detail={detail}
            editable={editable}
            key={`${run.id}:${run.status}`}
            onDone={async (message) => {
              setError(null);
              setNotice(message);
              await refresh();
            }}
            requireCsrf={requireCsrf}
            today={dhakaToday()}
          />
        ) : null}
      </div>
    );
  };

  const runs = runsQuery.data?.data ?? [];
  return (
    <section className="space-y-6">
      <PageHeader
        description="Work out each employee's pay for a month: salary by days, absence (basic ÷ 30 a day; 3 late days = 1 absence) and advance instalments."
        title="Monthly payroll"
      />
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="payroll-branch" label="Branch">
          <select
            className={selectClassName}
            id="payroll-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setOpenId(null);
              setNotice(null);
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
        <Field id="payroll-month" label="Month">
          <Input
            id="payroll-month"
            onChange={(event) => {
              setMonth(event.target.value);
              setOpenId(null);
              setNotice(null);
              setError(null);
            }}
            type="month"
            value={month}
          />
        </Field>
      </div>
      {canApprove ? (
        <SubmittedPayrolls
          accessToken={accessToken}
          onOpen={(nextBranchId, nextMonth) => {
            setSelectedBranchId(nextBranchId);
            setMonth(nextMonth);
            setOpenId(null);
            setNotice(null);
            setError(null);
          }}
        />
      ) : null}
      {runs.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Payrolls made:</span>
          {runs.map((run) => (
            <Button
              key={run.id}
              onClick={() => {
                setMonth(run.month);
                setOpenId(null);
              }}
              size="sm"
              type="button"
              variant={run.month === month ? "default" : "outline"}
            >
              {run.month} · {statusLabels[run.status]}
            </Button>
          ))}
        </div>
      ) : null}

      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {!validMonth ? <p className="text-sm text-destructive">Choose a month.</p> : null}
      {validMonth && detailQuery.isPending ? <LoadingState label="Loading payroll" /> : null}
      {detailQuery.isError ? (
        <ErrorState description={salaryMessage(detailQuery.error, "Please try again.")} title="Payroll could not be loaded" />
      ) : null}
      {detailQuery.data ? renderDetail(detailQuery.data.data) : null}
    </section>
  );
};

export { PayrollRunManagement };

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { getRun } from "@/features/payroll-runs/client/payroll-run-api";
import { SalaryPaymentPanel } from "@/features/payroll-runs/client/salary-payment-panel";
import { statusLabels } from "@/features/payroll-runs/types/payroll-run.types";
import { Field, salaryMessage, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { listPayableRuns } from "./salary-payments-api";

// Salary payments (Payroll step 6): for the accounts or cash desk. Every
// approved payroll of a branch with what is still to pay, months owing first;
// open one to record salaries as paid, reverse a wrong record, or print
// payslips.

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

const SalaryPaymentsManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;

  const runsQuery = useQuery({
    enabled: Boolean(branchId && accessToken),
    queryKey: queryKeys.salaryPayments.list(branchId ?? ""),
    queryFn: () => listPayableRuns(branchId ?? "", accessToken ?? ""),
  });
  const detailQuery = useQuery({
    enabled: Boolean(branchId && accessToken && month),
    queryKey: queryKeys.payrollRuns.month(branchId ?? "", month ?? ""),
    queryFn: () => getRun(branchId ?? "", month ?? "", accessToken ?? ""),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }
  const requireCsrf = () => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const runs = runsQuery.data?.data ?? [];
  const owing = runs.filter((run) => run.unpaidCount > 0);
  const detail = detailQuery.data?.data;
  const payable = detail?.run && ["APPROVED", "FINALIZED", "PAID"].includes(detail.run.status);

  return (
    <section className="space-y-6">
      <PageHeader
        description="Record salaries of approved payrolls as paid, reverse a wrong record, and print payslips."
        title="Salary payments"
      />
      <div className="max-w-sm">
        <Field id="payments-branch" label="Branch">
          <select
            className={selectClassName}
            id="payments-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setMonth(null);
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
      </div>

      {runsQuery.isPending ? <LoadingState label="Loading approved payrolls" /> : null}
      {runsQuery.isError ? (
        <ErrorState description={salaryMessage(runsQuery.error, "Please try again.")} title="Payrolls could not be loaded" />
      ) : null}
      {runsQuery.data && runs.length === 0 ? (
        <EmptyState
          description="Salaries can be paid once Head Office approves a month's payroll (Payroll → Monthly payroll)."
          title="No approved payroll"
        />
      ) : null}
      {runs.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {owing.length > 0
              ? `${owing.length} month(s) still owing: ${taka(owing.reduce((sum, run) => sum + Math.round(run.unpaidTotal * 100), 0) / 100)} taka to ${owing.reduce((sum, run) => sum + run.unpaidCount, 0)} employee(s).`
              : "Every approved payroll is paid."}
          </p>
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Month</th>
                  <th className="px-3 py-2">Payroll</th>
                  <th className="px-3 py-2 text-right">Net total</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Still to pay</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {runs.map((run) => (
                  <tr key={run.month}>
                    <td className="px-3 py-2 font-medium">{run.month}</td>
                    <td className="px-3 py-2">{statusLabels[run.status]}</td>
                    <td className="px-3 py-2 text-right">{taka(run.totalNet)}</td>
                    <td className="px-3 py-2 text-right">
                      {run.paidCount} of {run.paidCount + run.unpaidCount}
                    </td>
                    <td className={`px-3 py-2 text-right ${run.unpaidCount > 0 ? "font-medium text-amber-700" : ""}`}>
                      {run.unpaidCount > 0 ? `${taka(run.unpaidTotal)} (${run.unpaidCount})` : "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        onClick={() => {
                          setNotice(null);
                          setMonth(month === run.month ? null : run.month);
                        }}
                        size="sm"
                        type="button"
                        variant={month === run.month ? "default" : "outline"}
                      >
                        {month === run.month ? "Opened" : "Open"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
      {month && detailQuery.isPending ? <LoadingState label="Loading payroll" /> : null}
      {detailQuery.isError ? (
        <ErrorState description={salaryMessage(detailQuery.error, "Please try again.")} title="Payroll could not be loaded" />
      ) : null}
      {detail?.run && payable ? (
        <div className="space-y-2 border border-border bg-card/50 p-4">
          <p className="text-lg font-medium">Salaries for {detail.month}</p>
          <SalaryPaymentPanel
            accessToken={accessToken}
            branchId={branchId}
            detail={detail}
            editable={permissionCodes.includes("payroll.update")}
            key={`${detail.run.id}:${detail.run.status}`}
            onDone={async (message) => {
              setNotice(message);
              await queryClient.invalidateQueries({ queryKey: queryKeys.payrollRuns.all(branchId) });
              await queryClient.invalidateQueries({ queryKey: queryKeys.salaryPayments.list(branchId) });
            }}
            requireCsrf={requireCsrf}
            today={dhakaToday()}
          />
        </div>
      ) : null}
    </section>
  );
};

export { SalaryPaymentsManagement };

"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { paidText, payslipsHtml, statusLabels } from "@/features/payroll-runs/types/payroll-run.types";
import { printReport } from "@/features/results/client/result-report-panel";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import { queryKeys } from "@/lib/client/query-keys";
import { listPayslips } from "./employee-salary-api";

// Payroll step 6: an employee's payslips from approved payrolls, newest first.
const EmployeePayslips = ({
  accessToken,
  branchId,
  employeeId,
}: Readonly<{ accessToken: string; branchId: string; employeeId: string }>) => {
  const payslipsQuery = useQuery({
    queryKey: queryKeys.employeeSalaries.payslips(branchId, employeeId),
    queryFn: () => listPayslips(branchId, employeeId, accessToken),
  });
  const payslips = payslipsQuery.data?.data ?? [];
  return (
    <div className="space-y-2">
      <p className="font-medium">Payslips</p>
      {payslipsQuery.isPending ? <p className="text-sm text-muted-foreground">Loading payslips…</p> : null}
      {payslipsQuery.isError ? <p className="text-sm text-destructive">Payslips could not be loaded.</p> : null}
      {payslipsQuery.data && payslips.length === 0 ? (
        <p className="text-sm text-muted-foreground">No approved payroll for this employee yet.</p>
      ) : null}
      {payslips.length > 0 ? (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Month</th>
                <th className="px-3 py-2">Payroll</th>
                <th className="px-3 py-2 text-right">Net</th>
                <th className="px-3 py-2">Paid</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {payslips.map((slip) => (
                <tr key={slip.month}>
                  <td className="px-3 py-2">{slip.month}</td>
                  <td className="px-3 py-2">{statusLabels[slip.runStatus]}</td>
                  <td className="px-3 py-2 text-right">{taka(slip.item.netSalary)}</td>
                  <td className="px-3 py-2">{paidText(slip.item) || "Not paid"}</td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      onClick={() => printReport(payslipsHtml(slip.heading, slip.month, [slip.item]))}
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
      ) : null}
    </div>
  );
};

export { EmployeePayslips };

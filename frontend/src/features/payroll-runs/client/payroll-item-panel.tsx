"use client";

import { Button } from "@/components/ui/button";
import { taka } from "@/features/salary-setup/types/salary-setup.types";
import type { ItemView } from "../types/payroll-run.types";

// One employee's payroll line by line, with what it was worked out from.
const PayrollItemPanel = ({ item, onClose }: Readonly<{ item: ItemView; onClose: () => void }>) => {
  const { snapshot } = item;
  const attendance = snapshot.attendance;
  return (
    <div className="space-y-4 border border-border bg-card/50 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-medium">
            {item.employee.fullName}{" "}
            <span className="text-sm font-normal text-muted-foreground">({item.employee.employeeNo})</span>
          </p>
          <p className="text-muted-foreground">
            {item.employee.designationName ?? "—"} · employed {snapshot.employed.from} to {snapshot.employed.to} (
            {snapshot.employed.days} of {snapshot.daysInMonth} days)
          </p>
        </div>
        <Button onClick={onClose} size="sm" type="button" variant="outline">
          Close
        </Button>
      </div>

      {snapshot.warnings.length > 0 ? (
        <ul className="list-disc space-y-1 border border-amber-300 bg-amber-50 p-3 pl-6 text-amber-900">
          {snapshot.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      ) : null}

      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left">
          <tbody className="divide-y divide-border">
            {item.lines.map((line) => (
              <tr key={`${line.lineType}:${line.name}`}>
                <td className="px-3 py-2">{line.name}</td>
                <td className="px-3 py-2 text-right">
                  {line.isAddition ? "" : "− "}
                  {taka(line.amount)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-border font-medium">
            <tr>
              <td className="px-3 py-2">Gross / deductions / net</td>
              <td className="px-3 py-2 text-right">
                {taka(item.grossSalary)} / − {taka(item.totalDeduction)} / {taka(item.netSalary)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1">
          <p className="font-medium">Attendance</p>
          {attendance ? (
            <p className="text-muted-foreground">
              Working days {attendance.workingDays} · absent {attendance.absent} · late {attendance.late} · unpaid
              leave {attendance.unpaidLeaveDays} · no attendance {attendance.unmarked}
            </p>
          ) : (
            <p className="text-muted-foreground">No attendance for this month.</p>
          )}
          <p className="text-muted-foreground">
            Absence days {snapshot.absence.days} = absent {snapshot.absence.absentDays} + unpaid leave{" "}
            {snapshot.absence.unpaidLeaveDays} + {snapshot.absence.lateAsAbsence} for {snapshot.absence.lateDays} late
            day(s); {taka(snapshot.absence.basic)} ÷ 30 each = {taka(snapshot.absence.amount)}
            {snapshot.absence.deducted < snapshot.absence.amount ? ` (cut to ${taka(snapshot.absence.deducted)})` : ""}.
          </p>
        </div>
        <div className="space-y-1">
          <p className="font-medium">Salary by days</p>
          {snapshot.segments.map((segment) => (
            <p className="text-muted-foreground" key={segment.from}>
              {segment.from} to {segment.to} ({segment.days} days): {segment.payScale} —{" "}
              {segment.lines.map((line) => `${line.code} ${taka(line.amount)}`).join(", ")}
            </p>
          ))}
          {snapshot.advances.length > 0 ? (
            <p className="text-muted-foreground">
              Advances:{" "}
              {snapshot.advances
                .map(
                  (advance) =>
                    `${advance.advanceNo} #${advance.instalmentNo} ${taka(advance.amount)}${advance.deducted ? "" : " (not deducted)"}`,
                )
                .join(", ")}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export { PayrollItemPanel };

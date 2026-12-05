"use client";

import { taka } from "@/features/fees/types/fee.types";
import { type BillPlan, planStatusLabels } from "../types/fee-invoice.types";

type Props = Readonly<{
  plan: BillPlan;
  // When given, students that will be billed have a box to leave them out.
  selected?: ReadonlySet<string>;
  onToggle?: (studentId: string) => void;
}>;

// The preview of a bill run: one row per student, what they will be billed.
const BillPlanTable = ({ plan, selected, onToggle }: Props) => (
  <div className="space-y-2">
    <p className="text-sm">
      <span className="font-medium">{plan.title}</span> · due {plan.dueDate} · {plan.summary.students} students:{" "}
      <span className="font-medium">{plan.summary.toBill} to bill</span>
      {plan.summary.alreadyBilled > 0 ? `, ${plan.summary.alreadyBilled} already billed` : ""}
      {plan.summary.noFees > 0 ? `, ${plan.summary.noFees} with no fee set` : ""} · total{" "}
      <span className="font-medium">{taka(plan.summary.total)} taka</span>
    </p>
    {plan.summary.noFees > 0 ? (
      <p className="text-sm text-amber-800">
        Some classes have no fee set for these heads. Set them in Fees → Fee setup, then preview again.
      </p>
    ) : null}
    <div className="max-h-[28rem] overflow-auto border border-border bg-card">
      <table className="min-w-full text-left text-sm">
        <thead className="sticky top-0 border-b border-border bg-muted text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <tr>
            {onToggle ? <th className="px-3 py-2">Bill</th> : null}
            <th className="px-3 py-2">Class</th>
            <th className="px-3 py-2">Roll</th>
            <th className="px-3 py-2">Student</th>
            <th className="px-3 py-2">Fees</th>
            <th className="px-3 py-2 text-right">Discount</th>
            <th className="px-3 py-2 text-right">Total</th>
            <th className="px-3 py-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {plan.rows.map((row) => (
            <tr className={row.status === "NEW" ? undefined : "text-muted-foreground"} key={row.student.studentId}>
              {onToggle ? (
                <td className="px-3 py-2">
                  {row.status === "NEW" ? (
                    <input
                      aria-label={`Bill ${row.student.name}`}
                      checked={selected?.has(row.student.studentId) ?? false}
                      onChange={() => onToggle(row.student.studentId)}
                      type="checkbox"
                    />
                  ) : null}
                </td>
              ) : null}
              <td className="px-3 py-2">
                {row.student.className}
                {row.student.sectionName ? ` (${row.student.sectionName})` : ""}
              </td>
              <td className="px-3 py-2">{row.student.rollNumber ?? "—"}</td>
              <td className="px-3 py-2">
                {row.student.name}
                <span className="block text-xs text-muted-foreground">{row.student.studentNumber}</span>
              </td>
              <td className="px-3 py-2 text-xs">
                {row.lines.map((line) => `${line.headName} ${taka(line.amount)}`).join(", ") || "—"}
              </td>
              <td className="px-3 py-2 text-right">{row.discountTotal > 0 ? `− ${taka(row.discountTotal)}` : "—"}</td>
              <td className="px-3 py-2 text-right font-medium">{taka(row.total)}</td>
              <td className="px-3 py-2 text-xs">
                {planStatusLabels[row.status]}
                {row.existingInvoiceNo ? ` (${row.existingInvoiceNo})` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

export { BillPlanTable };

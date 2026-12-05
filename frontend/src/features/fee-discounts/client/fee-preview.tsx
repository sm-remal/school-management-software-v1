"use client";

import { useQuery } from "@tanstack/react-query";
import { ErrorState, LoadingState } from "@/components/shared";
import { feeMessage } from "@/features/fees/client/fee-shared";
import { taka } from "@/features/fees/types/fee.types";
import { queryKeys } from "@/lib/client/query-keys";
import { amountLabel, periodLabel } from "../types/fee-discount.types";
import { previewFees } from "./fee-discount-api";

// One month of the student's fees today: the monthly heads of their class,
// less approved discounts. Pending discounts are listed, not applied.
const FeePreview = ({
  accessToken,
  branchId,
  studentId,
}: Readonly<{ accessToken: string; branchId: string; studentId: string }>) => {
  const previewQuery = useQuery({
    queryKey: queryKeys.feeDiscounts.preview(branchId, studentId),
    queryFn: () => previewFees(branchId, studentId, accessToken),
  });
  if (previewQuery.isPending) return <LoadingState label="Loading monthly fees" />;
  if (previewQuery.isError) {
    return <ErrorState description={feeMessage(previewQuery.error, "Please try again.")} title="Fees could not be loaded" />;
  }
  const preview = previewQuery.data.data;
  const where = preview.student.className
    ? `${preview.student.className}${preview.student.sectionName ? `, section ${preview.student.sectionName}` : ""}${preview.student.rollNumber ? `, roll ${preview.student.rollNumber}` : ""}`
    : "no class this year";
  return (
    <div className="space-y-2 border border-border bg-muted/30 p-3 text-sm">
      <p className="font-medium">
        {preview.student.name} ({preview.student.studentNumber}) — {where}
      </p>
      {preview.lines.length === 0 ? (
        <p className="text-muted-foreground">
          No monthly fee is set for this class on {preview.date}. Set it in Fees → Fee setup.
        </p>
      ) : (
        <table className="text-left">
          <thead className="text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="py-1 pr-6">Monthly fee on {preview.date}</th>
              <th className="py-1 pr-6 text-right">Amount</th>
              <th className="py-1 pr-6 text-right">Discount</th>
              <th className="py-1 text-right">To pay</th>
            </tr>
          </thead>
          <tbody>
            {preview.lines.map((line) => (
              <tr key={line.headId}>
                <td className="py-1 pr-6">{line.headName}</td>
                <td className="py-1 pr-6 text-right">{taka(line.amount)}</td>
                <td className="py-1 pr-6 text-right">{line.discount > 0 ? `− ${taka(line.discount)}` : "—"}</td>
                <td className="py-1 text-right">{taka(line.net)}</td>
              </tr>
            ))}
            <tr className="border-t border-border font-medium">
              <td className="py-1 pr-6">Total a month</td>
              <td className="py-1 pr-6 text-right">{taka(preview.total)}</td>
              <td className="py-1 pr-6 text-right">{preview.discountTotal > 0 ? `− ${taka(preview.discountTotal)}` : "—"}</td>
              <td className="py-1 text-right">{taka(preview.net)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {preview.pending.length > 0 ? (
        <p className="text-amber-800">
          Waiting for approval (not counted above):{" "}
          {preview.pending
            .map((entry) => `${entry.head?.name ?? "all fees"} ${amountLabel(entry)}, ${periodLabel(entry)}`)
            .join("; ")}
        </p>
      ) : null}
    </div>
  );
};

export { FeePreview };

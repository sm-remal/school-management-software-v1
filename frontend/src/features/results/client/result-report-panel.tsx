"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { DuesWaiverList } from "@/features/exam-dues/client/dues-waiver-list";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  headingLines,
  type ReportKind,
  reportCsv,
  reportFileName,
  reportHtml,
  rowsFor,
  type Table,
  tablesFor,
} from "../types/result-report.types";
import { getTabulation } from "./result-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

// Opens the report as a printable page in a new tab and starts printing.
const printReport = (html: string) => {
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const view = window.open(url, "_blank");
  if (view) view.addEventListener("load", () => view.print(), { once: true });
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const ReportTable = ({ table }: Readonly<{ table: Table }>) => (
  <div className="space-y-2">
    <h3 className="font-semibold">{table.title}</h3>
    {table.rows.length === 0 ? (
      <p className="text-sm text-muted-foreground">Nothing to show.</p>
    ) : (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              {table.columns.map((column) => (
                <th className="whitespace-nowrap px-3 py-2" key={column}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {table.rows.map((row, rowIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: report rows are static and have no id
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: cells follow the column order
                  <td className="whitespace-nowrap px-3 py-2" key={cellIndex}>
                    {cell ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    {table.note ? <p className="text-xs text-muted-foreground">{table.note}</p> : null}
  </div>
);

type Props = Readonly<{ branchId: string; examId: string; accessToken: string; kind: ReportKind }>;

// Tabulation sheet, merit list and summary of one exam (step 6).
const ResultReportPanel = ({ branchId, examId, accessToken, kind }: Props) => {
  const [sectionId, setSectionId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const tabulationQuery = useQuery({
    queryKey: queryKeys.results.tabulation(branchId, examId),
    queryFn: () => getTabulation(branchId, examId, accessToken),
  });

  if (tabulationQuery.isPending) return <LoadingState label="Loading the report" />;
  if (tabulationQuery.isError) {
    const error = tabulationQuery.error;
    const notCalculated = error instanceof ApiError && error.code === "RESULT_NOT_CALCULATED";
    return (
      <ErrorState
        description={
          notCalculated
            ? "Calculate the results on the Results tab first."
            : error instanceof ApiError
              ? error.message
              : "Please try again."
        }
        title={notCalculated ? "No results yet" : "The report could not be loaded"}
      />
    );
  }

  const tabulation = tabulationQuery.data.data;
  const heading = headingLines(kind, tabulation, sectionId);
  const tables = tablesFor(kind, tabulation, sectionId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="block w-64 space-y-2 text-sm font-medium" htmlFor="report-section">
          <span className="block">Section</span>
          <select
            className={selectClassName}
            id="report-section"
            onChange={(event) => setSectionId(event.target.value || null)}
            value={sectionId ?? ""}
          >
            <option value="">All sections</option>
            {tabulation.sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <Button
            onClick={() =>
              saveBlob(
                new Blob([reportCsv(heading, tables)], { type: "text/csv;charset=utf-8" }),
                reportFileName(kind, tabulation, sectionId),
              )
            }
            type="button"
            variant="outline"
          >
            Download CSV (Excel)
          </Button>
          <Button onClick={() => printReport(reportHtml(heading, tables))} type="button" variant="outline">
            Print
          </Button>
        </div>
      </div>

      {tabulation.calculated ? null : (
        <p className="border border-border bg-amber-50 p-3 text-sm text-amber-900">
          The marks changed after these results were calculated. Recalculate on the Results tab before printing.
        </p>
      )}

      <DuesWaiverList
        branchId={branchId}
        kind="EXAM_RESULT"
        onChanged={() => queryClient.invalidateQueries({ queryKey: queryKeys.results.tabulation(branchId, examId) })}
        rows={rowsFor(tabulation, sectionId)}
        target={{ examId }}
        title="Results withheld for unpaid fees"
      />

      <div className="space-y-1 text-center text-sm">
        {heading.map((line, index) => (
          <p className={index === 0 ? "text-base font-semibold" : undefined} key={line}>
            {line}
          </p>
        ))}
      </div>

      {tables.map((table) => (
        <ReportTable key={table.title} table={table} />
      ))}
    </div>
  );
};

export { printReport, ReportTable, ResultReportPanel };

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listExams } from "@/features/exams/client/exam-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  cellLabel,
  gpaLabel,
  outcomeLabels,
  outcomeStyles,
  type ResultSheet,
  stateOf,
} from "../types/result.types";
import type { ReportKind } from "../types/result-report.types";
import { changeResults, getResults, type ResultAction } from "./result-api";
import { ResultReportPanel } from "./result-report-panel";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string => {
  if (!(error instanceof ApiError)) return fallback;
  if (Array.isArray(error.details) && error.details.length > 0) {
    return `${error.message}: ${error.details.slice(0, 3).join("; ")}${error.details.length > 3 ? " …" : ""}`;
  }
  return error.message;
};

const resultStatuses = new Set(["SCHEDULED", "ONGOING", "COMPLETED", "PUBLISHED"]);

type Tab = "results" | ReportKind;
const tabs: readonly { id: Tab; label: string }[] = [
  { id: "results", label: "Results" },
  { id: "tabulation", label: "Tabulation sheet" },
  { id: "merit", label: "Merit list" },
  { id: "summary", label: "Summary" },
];

// Single-exam results (Phase 7.6): calculate from locked marks, then publish.
const ResultManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState("");
  const [tab, setTab] = useState<Tab>("results");

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;
  const can = (code: string) => permissionCodes.includes(code);

  const yearsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });
  const years = yearsQuery.data?.data ?? [];
  const academicYearId = selectedYearId ?? years.find((year) => year.isCurrent)?.id ?? years[0]?.id ?? null;

  const examsQuery = useQuery({
    enabled: ready && academicYearId !== null,
    queryKey: queryKeys.exams.list(branchId ?? "", { academicYearId: academicYearId ?? "" }),
    queryFn: () => listExams(branchId ?? "", { academicYearId: academicYearId ?? "" }, accessToken ?? ""),
  });
  const exams = (examsQuery.data?.data ?? []).filter((exam) => resultStatuses.has(exam.status));
  const examId = selectedExamId && exams.some((exam) => exam.id === selectedExamId) ? selectedExamId : null;

  const resultKey = queryKeys.results.exam(branchId ?? "", examId ?? "");
  const resultQuery = useQuery({
    enabled: ready && examId !== null,
    queryKey: resultKey,
    queryFn: () => getResults(branchId ?? "", examId ?? "", accessToken ?? ""),
  });

  const actionMutation = useMutation({
    mutationFn: (input: { action: ResultAction; reason: string | null }) => {
      if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      return changeResults(branchId ?? "", examId ?? "", input.action, input.reason, accessToken ?? "", csrfToken);
    },
    onSuccess: async (response, input) => {
      queryClient.setQueryData(resultKey, response);
      await queryClient.invalidateQueries({ queryKey: ["exams", branchId ?? ""] });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.results.tabulation(branchId ?? "", examId ?? ""),
      });
      setError(null);
      setAskReason(false);
      setReason("");
      setNotice(
        input.action === "calculate"
          ? "Results calculated."
          : input.action === "publish"
            ? "Results published. Marks of this exam can no longer change."
            : "Results unpublished. Marks can be unlocked and corrected again.",
      );
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The results could not be changed.")),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const run = (action: ResultAction, withReason: string | null = null) => {
    setNotice(null);
    actionMutation.mutate({ action, reason: withReason });
  };
  const busy = actionMutation.isPending;

  const renderSheet = (sheet: ResultSheet) => {
    const state = stateOf(sheet);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 text-sm">
            <p>
              <span className="font-semibold">
                {sheet.exam.className} — {sheet.exam.name}
              </span>{" "}
              · grading scale: {sheet.scaleName ?? "none"}
            </p>
            <p className="text-muted-foreground">
              {state === "published" && `Published on ${sheet.exam.publishedAt?.slice(0, 10)}.`}
              {state === "ready" && "Calculated from the locked marks. Ready to publish."}
              {state === "stale" && "Every sheet is locked. Calculate to see the results."}
              {state === "blocked" && "Results can be calculated once every mark sheet is complete and locked."}
            </p>
            {sheet.summary.students > 0 && sheet.rows.some((row) => row.outcome) ? (
              <p>
                {sheet.summary.students} students · {sheet.summary.passed} passed · {sheet.summary.failed} failed
                {sheet.summary.absent ? ` · ${sheet.summary.absent} absent` : ""}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {can("results.create") && (state === "stale" || state === "ready") ? (
              <Button disabled={busy} onClick={() => run("calculate")} type="button" variant="outline">
                {state === "ready" ? "Recalculate" : "Calculate results"}
              </Button>
            ) : null}
            {can("results.publish") && (state === "stale" || state === "ready") ? (
              <Button disabled={busy} onClick={() => run("publish")} type="button">
                Publish
              </Button>
            ) : null}
            {can("results.revoke") && state === "published" ? (
              <Button disabled={busy} onClick={() => setAskReason(true)} type="button" variant="outline">
                Unpublish
              </Button>
            ) : null}
          </div>
        </div>

        {error ? <ErrorState description={error} title="Not done" /> : null}
        {notice ? <p className="text-sm text-green-700">{notice}</p> : null}

        {askReason ? (
          <form
            className="space-y-3 border border-border bg-card p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (reason.trim().length >= 3) run("unpublish", reason.trim());
            }}
          >
            <label className="block space-y-2 text-sm font-medium" htmlFor="result-reason">
              <span>Why are you unpublishing the results? This is kept in the audit log.</span>
              <Input id="result-reason" onChange={(event) => setReason(event.target.value)} value={reason} />
            </label>
            <div className="flex gap-2">
              <Button disabled={busy || reason.trim().length < 3} type="submit">
                Unpublish
              </Button>
              <Button onClick={() => setAskReason(false)} type="button" variant="outline">
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        {sheet.problems.length > 0 ? (
          <div className="border border-border bg-muted/50 p-3 text-sm">
            <p className="font-medium">Not ready yet:</p>
            <ul className="list-disc pl-5">
              {sheet.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {sheet.rows.length === 0 ? (
          <EmptyState description="No active students take this exam's subjects." title="No students" />
        ) : (
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Merit</th>
                  <th className="px-3 py-2">Roll</th>
                  <th className="px-3 py-2">Student</th>
                  {sheet.subjects.map((subject) => (
                    <th className="px-3 py-2" key={subject.id}>
                      {subject.code ?? subject.name}
                    </th>
                  ))}
                  <th className="px-3 py-2">Total</th>
                  <th className="px-3 py-2">GPA</th>
                  <th className="px-3 py-2">Grade</th>
                  <th className="px-3 py-2">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sheet.rows.map((row) => (
                  <tr key={row.studentId}>
                    <td className="px-3 py-2">
                      {row.classRank ?? "—"}
                      {row.sectionRank ? (
                        <span className="block text-xs text-muted-foreground">sec. {row.sectionRank}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      {row.rollNumber ?? "—"}
                      {row.section ? <span className="block text-xs text-muted-foreground">{row.section}</span> : null}
                    </td>
                    <td className="px-3 py-2">
                      <p className="font-medium">{row.name}</p>
                      <p className="text-xs text-muted-foreground">{row.studentNumber}</p>
                    </td>
                    {sheet.subjects.map((subject) => {
                      const cell = row.subjects[subject.id];
                      return (
                        <td
                          className={`px-3 py-2 ${cell?.gradePoint === 0 ? "text-destructive" : ""}`}
                          key={subject.id}
                        >
                          {cellLabel(cell)}
                          {cell?.isFourth ? <span className="block text-xs text-muted-foreground">4th</span> : null}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">{row.totalMarks ?? "—"}</td>
                    <td className="px-3 py-2 font-medium">{gpaLabel(row.gpa)}</td>
                    <td className="px-3 py-2">{row.grade ?? "—"}</td>
                    <td className="px-3 py-2">
                      {row.outcome ? (
                        <span className={`px-2 py-1 text-xs ${outcomeStyles[row.outcome]}`}>
                          {outcomeLabels[row.outcome]}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderBody = () => {
    if (yearsQuery.isPending || (academicYearId !== null && examsQuery.isPending)) {
      return <LoadingState label="Loading exams" />;
    }
    const loadError = yearsQuery.error ?? examsQuery.error;
    if (loadError) return <ErrorState description={messageOf(loadError, "Please try again.")} title="Exams could not be loaded" />;
    if (!examId) {
      return (
        <EmptyState
          description="Choose an exam. Only scheduled or published exams are listed."
          title={exams.length === 0 ? "No scheduled exam" : "Choose an exam"}
        />
      );
    }
    if (tab !== "results") {
      return (
        <ResultReportPanel accessToken={accessToken} branchId={branchId} examId={examId} key={examId} kind={tab} />
      );
    }
    if (resultQuery.isPending) return <LoadingState label="Loading results" />;
    if (resultQuery.isError) {
      return <ErrorState description={messageOf(resultQuery.error, "Please try again.")} title="Results could not be loaded" />;
    }
    return renderSheet(resultQuery.data.data);
  };

  const pick = (change: () => void) => {
    change();
    setError(null);
    setNotice(null);
    setAskReason(false);
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Calculate exam results from locked marks with the board grading rules, then publish them."
        title="Results"
      />
      <div className="grid gap-4 md:grid-cols-3">
        <label className="block space-y-2 text-sm font-medium" htmlFor="result-branch">
          <span className="block">Branch</span>
          <select
            className={selectClassName}
            id="result-branch"
            onChange={(event) =>
              pick(() => {
                setSelectedBranchId(event.target.value);
                setSelectedYearId(null);
                setSelectedExamId(null);
              })
            }
            value={branchId}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="result-year">
          <span className="block">Academic year</span>
          <select
            className={selectClassName}
            disabled={years.length === 0}
            id="result-year"
            onChange={(event) =>
              pick(() => {
                setSelectedYearId(event.target.value);
                setSelectedExamId(null);
              })
            }
            value={academicYearId ?? ""}
          >
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isCurrent ? " (Current)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="result-exam">
          <span className="block">Exam</span>
          <select
            className={selectClassName}
            disabled={exams.length === 0}
            id="result-exam"
            onChange={(event) => pick(() => setSelectedExamId(event.target.value || null))}
            value={examId ?? ""}
          >
            <option value="">Choose an exam</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.class.name} — {exam.name}
                {exam.status === "PUBLISHED" ? " (published)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {examId ? (
        <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist">
          {tabs.map((item) => (
            <Button
              aria-selected={tab === item.id}
              key={item.id}
              onClick={() => setTab(item.id)}
              role="tab"
              type="button"
              variant={tab === item.id ? "default" : "outline"}
            >
              {item.label}
            </Button>
          ))}
        </div>
      ) : null}
      {renderBody()}
    </section>
  );
};

export { ResultManagement };

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { DuesWaiverList } from "@/features/exam-dues/client/dues-waiver-list";
import { printReportCards } from "@/features/report-cards/client/report-card-api";
import { printReport } from "@/features/results/client/result-report-panel";
import { reportCsv, reportHtml } from "@/features/results/types/result-report.types";
import { outcomeLabels, outcomeStyles } from "@/features/results/types/result.types";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type AnnualSheet,
  annualTable,
  attendanceLabel,
  conductLabel,
  headingOf,
  promotionLabels,
  promotionStyles,
  rowsOf,
  stateOf,
  termLabel,
} from "../types/annual-result.types";
import {
  type AnnualAction,
  type AnnualKey,
  changeAnnualResults,
  changePromotion,
  getAnnualResults,
  type PromotionAction,
} from "./annual-result-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string => {
  if (!(error instanceof ApiError)) return fallback;
  const details = error.details;
  if (Array.isArray(details) && details.length > 0 && typeof details[0] === "string") {
    return `${error.message}: ${details.join(" ")}`;
  }
  return error.message;
};

const description =
  "Annual result from the three Semester Final exams (25% / 25% / 50%), with attendance and conduct.";

const stateText: Readonly<Record<ReturnType<typeof stateOf>, string>> = {
  published:
    "Published. Report cards can be printed. Conduct grades of this class are frozen. Unpublish to correct anything. A student who did not pass is not promoted unless the head of institution allows it.",
  blocked: "The annual result cannot be calculated yet:",
  new: "Ready to calculate.",
  ready: "Calculated and up to date. Check it, then publish.",
  stale: "Marks or attendance changed since the last calculation. Calculate again before publishing.",
};

// Annual results (Phase 7 step 7 part 3): pick a year and class.
const AnnualResultManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The student whose promotion the head of institution is deciding.
  const [promotionFor, setPromotionFor] = useState<{
    studentId: string;
    name: string;
    action: PromotionAction;
  } | null>(null);
  const [promotionReason, setPromotionReason] = useState("");
  const [printing, setPrinting] = useState(false);
  const can = (code: string) => permissionCodes.includes(code);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;

  const yearsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });
  const years = yearsQuery.data?.data ?? [];
  const academicYearId = selectedYearId ?? years.find((year) => year.isCurrent)?.id ?? years[0]?.id ?? null;

  const classesQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.classes.list(branchId ?? ""),
    queryFn: () => listClasses(branchId ?? "", accessToken ?? ""),
  });
  const classes = [...(classesQuery.data?.data ?? [])]
    .filter((entry) => entry.status === "ACTIVE")
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
  const classId = selectedClassId && classes.some((entry) => entry.id === selectedClassId) ? selectedClassId : null;

  const key: AnnualKey | null =
    branchId && academicYearId && classId ? { branchId, academicYearId, classId } : null;
  const queryKey = queryKeys.annualResults.sheet(branchId ?? "", academicYearId ?? "", classId ?? "");
  const sheetQuery = useQuery({
    enabled: ready && key !== null,
    queryKey,
    queryFn: () => getAnnualResults(key as AnnualKey, accessToken ?? ""),
  });

  const actionMutation = useMutation({
    mutationFn: (input: { action: AnnualAction; reason: string | null }) => {
      if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      return changeAnnualResults(key as AnnualKey, input.action, input.reason, accessToken ?? "", csrfToken);
    },
    onSuccess: (response, input) => {
      queryClient.setQueryData(queryKey, { data: response.data });
      setAskReason(false);
      setReason("");
      setError(null);
      setNotice(
        input.action === "calculate"
          ? "Annual result calculated."
          : input.action === "publish"
            ? "Annual result published."
            : "Annual result unpublished.",
      );
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The annual result could not be changed.")),
  });

  const promotionMutation = useMutation({
    mutationFn: (input: { studentId: string; action: PromotionAction; reason: string }) => {
      if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      return changePromotion(key as AnnualKey, input.studentId, input.action, input.reason, accessToken ?? "", csrfToken);
    },
    onSuccess: (response, input) => {
      queryClient.setQueryData(queryKey, { data: response.data });
      setPromotionFor(null);
      setPromotionReason("");
      setError(null);
      setNotice(input.action === "approve" ? "Promotion approved." : "Promotion approval withdrawn.");
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The promotion could not be changed.")),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const run = (action: AnnualAction, withReason: string | null = null) => {
    setNotice(null);
    setError(null);
    actionMutation.mutate({ action, reason: withReason });
  };
  const busy = actionMutation.isPending || promotionMutation.isPending;
  // Report cards (part 5): only for a published annual result.
  const printCards = (filter: { sectionId?: string | null; studentId?: string }) => {
    if (!key) return;
    setNotice(null);
    setError(null);
    setPrinting(true);
    printReportCards(key, filter, accessToken)
      .then(({ printed, withheld }) => {
        const left =
          withheld.length > 0
            ? ` Not printed (unpaid fees): ${withheld
                .map((entry) => `${entry.name}${entry.rollNumber ? ` (roll ${entry.rollNumber})` : ""}`)
                .join(", ")}.`
            : "";
        if (printed === 0) setNotice(`There are no report cards to print.${left}`);
        else if (left) setNotice(`${printed} report card(s) sent to print.${left}`);
      })
      .catch((printError: unknown) => setError(messageOf(printError, "The report cards could not be printed.")))
      .finally(() => setPrinting(false));
  };
  const openPromotion = (studentId: string, name: string, action: PromotionAction) => {
    setNotice(null);
    setError(null);
    setPromotionReason("");
    setPromotionFor({ studentId, name, action });
  };

  const renderSheet = (sheet: AnnualSheet) => {
    const state = stateOf(sheet);
    const sections = [
      ...new Map(sheet.rows.flatMap((row) => (row.section ? [[row.section.id, row.section]] : []))).values(),
    ].sort((a, b) => a.name.localeCompare(b.name));
    const sectionName = sections.find((entry) => entry.id === sectionId)?.name ?? null;
    const rows = rowsOf(sheet, sectionId);
    const heading = headingOf(sheet, sectionName);
    const table = annualTable(sheet, sectionId);
    return (
      <div className="space-y-4">
        <div className="space-y-2 border border-border bg-card p-4 text-sm">
          <p className="font-medium">Semester Final exams</p>
          <ul className="space-y-1">
            {sheet.terms.map((term) => (
              <li key={term.semesterId}>
                {term.semesterName} ({term.weight}%):{" "}
                {term.exam ? `${term.exam.name} — ${term.exam.status.toLowerCase()}` : "no Semester Final exam"}
              </li>
            ))}
          </ul>
          <p className={state === "blocked" || state === "stale" ? "text-destructive" : ""}>{stateText[state]}</p>
          {state === "blocked" ? (
            <ul className="list-disc pl-5 text-destructive">
              {sheet.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          ) : null}
          {sheet.calculatedAt ? (
            <p className="text-muted-foreground">
              Last calculated {sheet.calculatedAt.slice(0, 10)} · grading {sheet.scaleName ?? "—"} · {sheet.summary.students}{" "}
              students, {sheet.summary.passed} passed, {sheet.summary.failed} failed
              {sheet.summary.absent > 0 ? `, ${sheet.summary.absent} absent` : ""} · {sheet.summary.promoted}{" "}
              promoted, {sheet.summary.notPromoted} not promoted
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-1">
            {sheet.status !== "PUBLISHED" && can("results.create") ? (
              <Button disabled={busy || state === "blocked"} onClick={() => run("calculate")} type="button" variant="outline">
                {sheet.status === "NOT_CALCULATED" ? "Calculate" : "Calculate again"}
              </Button>
            ) : null}
            {sheet.status !== "PUBLISHED" && can("results.publish") ? (
              <Button disabled={busy || state === "blocked" || state === "new"} onClick={() => run("publish")} type="button">
                Publish
              </Button>
            ) : null}
            {sheet.status === "PUBLISHED" && can("results.revoke") ? (
              <Button disabled={busy} onClick={() => setAskReason(true)} type="button" variant="outline">
                Unpublish
              </Button>
            ) : null}
          </div>
        </div>

        {askReason ? (
          <form
            className="space-y-3 border border-border bg-card p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (reason.trim().length >= 3) run("unpublish", reason.trim());
            }}
          >
            <label className="block space-y-2 text-sm font-medium" htmlFor="annual-reason">
              <span>Why are you unpublishing the annual result? This is kept in the audit log.</span>
              <Input id="annual-reason" onChange={(event) => setReason(event.target.value)} value={reason} />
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
        {promotionFor ? (
          <form
            className="space-y-3 border border-border bg-card p-4"
            onSubmit={(event) => {
              event.preventDefault();
              const text = promotionReason.trim();
              if (text.length >= 3) promotionMutation.mutate({ ...promotionFor, reason: text });
            }}
          >
            <label className="block space-y-2 text-sm font-medium" htmlFor="promotion-reason">
              <span>
                {promotionFor.action === "approve"
                  ? `Why may ${promotionFor.name} be promoted without passing? The reason is kept on record.`
                  : `Why are you withdrawing the promotion of ${promotionFor.name}? This is kept in the audit log.`}
              </span>
              <Input
                id="promotion-reason"
                maxLength={500}
                onChange={(event) => setPromotionReason(event.target.value)}
                value={promotionReason}
              />
            </label>
            <div className="flex gap-2">
              <Button disabled={busy || promotionReason.trim().length < 3} type="submit">
                {promotionFor.action === "approve" ? "Allow promotion" : "Withdraw approval"}
              </Button>
              <Button onClick={() => setPromotionFor(null)} type="button" variant="outline">
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
        {error ? <ErrorState description={error} title="Not done" /> : null}
        {notice ? <p className="text-sm text-green-700">{notice}</p> : null}

        {sheet.rows.length === 0 ? null : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <label className="block space-y-2 text-sm font-medium" htmlFor="annual-section">
                <span className="block">Section</span>
                <select
                  className={selectClassName}
                  id="annual-section"
                  onChange={(event) => setSectionId(event.target.value || null)}
                  value={sectionId ?? ""}
                >
                  <option value="">All sections (class merit)</option>
                  {sections.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.name}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                onClick={() =>
                  saveBlob(
                    new Blob([reportCsv(heading, [table])], { type: "text/csv;charset=utf-8" }),
                    `annual-${sheet.class.name}-${sectionName ?? "all"}-${sheet.academicYear.name}.csv`.replace(/[\s/\\]+/g, "_"),
                  )
                }
                type="button"
                variant="outline"
              >
                Download CSV (Excel)
              </Button>
              <Button onClick={() => printReport(reportHtml(heading, [table]))} type="button" variant="outline">
                Print
              </Button>
              {sheet.status === "PUBLISHED" ? (
                <Button disabled={printing} onClick={() => printCards({ sectionId })} type="button">
                  {printing ? "Preparing…" : sectionName ? `Print report cards (section ${sectionName})` : "Print report cards"}
                </Button>
              ) : null}
            </div>

            {academicYearId && branchId ? (
              <DuesWaiverList
                branchId={branchId}
                kind="ANNUAL_RESULT"
                onChanged={() => queryClient.invalidateQueries({ queryKey })}
                rows={rows.map((row) => ({ ...row, section: row.section?.name ?? null }))}
                target={{ academicYearId }}
                title="Report cards held back for unpaid fees"
              />
            ) : null}

            <div className="overflow-x-auto border border-border bg-card">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Roll</th>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Section</th>
                    <th className="px-3 py-2">Total</th>
                    <th className="px-3 py-2">GPA</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Merit</th>
                    <th className="px-3 py-2">Promotion</th>
                    <th className="px-3 py-2">Attendance</th>
                    <th className="px-3 py-2">Conduct</th>
                    <th className="px-3 py-2 text-right">Subjects</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => (
                    <Fragment key={row.studentId}>
                      <tr>
                        <td className="px-3 py-2">{row.rollNumber ?? "—"}</td>
                        <td className="px-3 py-2">
                          <p className="font-medium">{row.name}</p>
                          <p className="text-xs text-muted-foreground">{row.studentNumber}</p>
                        </td>
                        <td className="px-3 py-2">{row.section?.name ?? "—"}</td>
                        <td className="px-3 py-2">{row.totalMarks}</td>
                        <td className="px-3 py-2 font-medium">
                          {row.gpa.toFixed(2)} ({row.grade})
                        </td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-1 text-xs ${outcomeStyles[row.outcome]}`}>
                            {outcomeLabels[row.outcome]}
                          </span>
                        </td>
                        <td className="px-3 py-2">{(sectionId ? row.sectionRank : row.classRank) ?? "—"}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-1 text-xs ${promotionStyles[row.promotion.status]}`}>
                            {promotionLabels[row.promotion.status]}
                          </span>
                          {row.promotion.decision ? (
                            <p className="mt-1 max-w-56 text-xs text-muted-foreground">
                              {row.promotion.decision.reason} — {row.promotion.decision.decidedByName ?? "unknown"},{" "}
                              {row.promotion.decision.decidedAt.slice(0, 10)}
                            </p>
                          ) : null}
                          {sheet.status === "PUBLISHED" && can("results.approve") && row.promotion.status !== "PROMOTED" ? (
                            <Button
                              className="mt-1"
                              disabled={busy}
                              onClick={() =>
                                openPromotion(
                                  row.studentId,
                                  row.name,
                                  row.promotion.status === "NOT_PROMOTED" ? "approve" : "withdraw",
                                )
                              }
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              {row.promotion.status === "NOT_PROMOTED" ? "Allow" : "Withdraw"}
                            </Button>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">{attendanceLabel(row)}</td>
                        <td className="px-3 py-2">{conductLabel(row)}</td>
                        <td className="space-x-2 whitespace-nowrap px-3 py-2 text-right">
                          {sheet.status === "PUBLISHED" ? (
                            <Button
                              disabled={printing}
                              onClick={() => printCards({ studentId: row.studentId })}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Card
                            </Button>
                          ) : null}
                          <Button
                            onClick={() => setExpanded(expanded === row.studentId ? null : row.studentId)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            {expanded === row.studentId ? "Hide" : "Show"}
                          </Button>
                        </td>
                      </tr>
                      {expanded === row.studentId ? (
                        <tr>
                          <td className="bg-muted/30 px-3 py-2" colSpan={11}>
                            <table className="text-xs">
                              <thead>
                                <tr>
                                  <th className="px-2 py-1 text-left">Subject</th>
                                  {sheet.terms.map((term) => (
                                    <th className="px-2 py-1 text-left" key={term.semesterId}>
                                      {term.semesterName} %
                                    </th>
                                  ))}
                                  <th className="px-2 py-1 text-left">Weighted</th>
                                  <th className="px-2 py-1 text-left">Grade</th>
                                  <th className="px-2 py-1 text-left">Point</th>
                                </tr>
                              </thead>
                              <tbody>
                                {row.subjects.map((cell) => (
                                  <tr className={cell.failed ? "text-destructive" : undefined} key={cell.subjectId}>
                                    <td className="px-2 py-1">
                                      {sheet.subjects.find((subject) => subject.id === cell.subjectId)?.name ?? "—"}
                                      {cell.isFourth ? " (4th)" : ""}
                                    </td>
                                    {cell.terms.map((term, index) => (
                                      <td className="px-2 py-1" key={sheet.terms[index]?.semesterId ?? index}>
                                        {termLabel(term)}
                                      </td>
                                    ))}
                                    <td className="px-2 py-1">{cell.weightedMarks}</td>
                                    <td className="px-2 py-1">{cell.grade}</td>
                                    <td className="px-2 py-1">{cell.gradePoint.toFixed(2)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderBody = () => {
    if (yearsQuery.isPending || classesQuery.isPending) return <LoadingState label="Loading classes" />;
    const loadError = yearsQuery.error ?? classesQuery.error;
    if (loadError) {
      return <ErrorState description={messageOf(loadError, "Please try again.")} title="Classes could not be loaded" />;
    }
    if (!key) return <EmptyState description="Choose an academic year and a class." title="Choose a class" />;
    if (sheetQuery.isPending) return <LoadingState label="Loading annual result" />;
    if (sheetQuery.isError) {
      return (
        <ErrorState description={messageOf(sheetQuery.error, "Please try again.")} title="Annual result could not be loaded" />
      );
    }
    return renderSheet(sheetQuery.data.data);
  };

  const resetSheet = () => {
    setSectionId(null);
    setExpanded(null);
    setAskReason(false);
    setPromotionFor(null);
    setError(null);
    setNotice(null);
  };

  return (
    <section className="space-y-6">
      <PageHeader description={description} title="Annual results" />
      <div className="grid gap-4 md:grid-cols-3">
        <label className="block space-y-2 text-sm font-medium" htmlFor="annual-branch">
          <span className="block">Branch</span>
          <select
            className={selectClassName}
            id="annual-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
              setSelectedClassId(null);
              resetSheet();
            }}
            value={branchId}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="annual-year">
          <span className="block">Academic year</span>
          <select
            className={selectClassName}
            disabled={years.length === 0}
            id="annual-year"
            onChange={(event) => {
              setSelectedYearId(event.target.value);
              resetSheet();
            }}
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
        <label className="block space-y-2 text-sm font-medium" htmlFor="annual-class">
          <span className="block">Class</span>
          <select
            className={selectClassName}
            disabled={classes.length === 0}
            id="annual-class"
            onChange={(event) => {
              setSelectedClassId(event.target.value || null);
              resetSheet();
            }}
            value={classId ?? ""}
          >
            <option value="">Choose a class</option>
            {classes.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {renderBody()}
    </section>
  );
};

export { AnnualResultManagement };

"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listExams } from "@/features/exams/client/exam-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { roleLabels, statusLabels, statusStyles } from "../types/marks.types";
import { MarkSheetPanel } from "./mark-sheet-panel";
import { getMarksOverview, type SheetKey } from "./marks-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

// Exams that can have marks: scheduled or later, not cancelled.
const markableStatuses = new Set(["SCHEDULED", "ONGOING", "COMPLETED", "PUBLISHED"]);

// Marks entry (Phase 7.4): pick an exam, then a section + subject sheet.
const MarksManagement = () => {
  const { accessToken, assignedBranches, csrfToken } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [openSheet, setOpenSheet] = useState<SheetKey | null>(null);
  const [onlyMine, setOnlyMine] = useState(true);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;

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
  const exams = (examsQuery.data?.data ?? []).filter((exam) => markableStatuses.has(exam.status));
  const examId = selectedExamId && exams.some((exam) => exam.id === selectedExamId) ? selectedExamId : null;

  const overviewQuery = useQuery({
    enabled: ready && examId !== null,
    queryKey: queryKeys.marks.overview(branchId ?? "", examId ?? ""),
    queryFn: () => getMarksOverview(branchId ?? "", examId ?? "", accessToken ?? ""),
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

  if (openSheet) {
    return (
      <section className="space-y-6">
        <PageHeader description="Enter, submit, verify and lock exam marks." title="Marks entry" />
        <MarkSheetPanel
          accessToken={accessToken}
          key={`${openSheet.sectionId}-${openSheet.subjectId}`}
          onBack={() => setOpenSheet(null)}
          requireCsrf={requireCsrf}
          sheetKey={openSheet}
        />
      </section>
    );
  }

  const renderSheets = () => {
    if (!examId) {
      return (
        <EmptyState
          description="Choose an exam. Only scheduled exams are listed."
          title={exams.length === 0 ? "No scheduled exam" : "Choose an exam"}
        />
      );
    }
    if (overviewQuery.isPending) return <LoadingState label="Loading mark sheets" />;
    if (overviewQuery.isError) {
      return <ErrorState description={messageOf(overviewQuery.error, "Please try again.")} title="Mark sheets could not be loaded" />;
    }
    const all = overviewQuery.data.data.sheets;
    const mine = all.filter((sheet) => sheet.canEnter || sheet.canLock);
    const sheets = onlyMine && mine.length < all.length ? mine : all;
    if (sheets.length === 0) {
      return <EmptyState description="Add subjects to the exam and sections to the class first." title="No mark sheets" />;
    }
    return (
      <div className="space-y-3">
        {mine.length < all.length ? (
          <label className="flex items-center gap-2 text-sm">
            <input checked={onlyMine} onChange={(event) => setOnlyMine(event.target.checked)} type="checkbox" />
            Show only the sheets I enter or lock ({mine.length})
          </label>
        ) : null}
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Section</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Exam date</th>
                <th className="px-4 py-3">Entered</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sheets.map((sheet) => (
                <tr key={`${sheet.section.id}-${sheet.subject.id}`}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{sheet.section.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Class teacher: {sheet.section.classTeacherName ?? "not assigned"}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {sheet.subject.name}
                    {roleLabels[sheet.subject.role] ? (
                      <span className="ml-1 text-xs text-muted-foreground">({roleLabels[sheet.subject.role]})</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{sheet.examDate ?? "—"}</td>
                  <td className="px-4 py-3">
                    {sheet.entered}/{sheet.students}
                    {sheet.absent > 0 ? <span className="text-xs text-muted-foreground"> ({sheet.absent} absent)</span> : null}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 text-xs ${statusStyles[sheet.status]}`}>{statusLabels[sheet.status]}</span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      disabled={sheet.students === 0}
                      onClick={() =>
                        setOpenSheet({ branchId, examId, sectionId: sheet.section.id, subjectId: sheet.subject.id })
                      }
                      size="sm"
                      type="button"
                      variant={sheet.canEnter || sheet.canLock ? "default" : "outline"}
                    >
                      {sheet.canEnter && (sheet.status === "NOT_STARTED" || sheet.status === "DRAFT")
                        ? "Enter marks"
                        : sheet.canLock && sheet.status === "SUBMITTED"
                          ? "Verify"
                          : "View"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const loading = yearsQuery.isPending || (academicYearId !== null && examsQuery.isPending);
  const loadError = yearsQuery.error ?? examsQuery.error;

  return (
    <section className="space-y-6">
      <PageHeader description="Enter, submit, verify and lock exam marks." title="Marks entry" />

      <div className="grid gap-4 md:grid-cols-3">
        <label className="block space-y-2 text-sm font-medium" htmlFor="marks-branch">
          <span className="block">Branch</span>
          <select
            className={selectClassName}
            id="marks-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
              setSelectedExamId(null);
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
        <label className="block space-y-2 text-sm font-medium" htmlFor="marks-year">
          <span className="block">Academic year</span>
          <select
            className={selectClassName}
            disabled={years.length === 0}
            id="marks-year"
            onChange={(event) => {
              setSelectedYearId(event.target.value);
              setSelectedExamId(null);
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
        <label className="block space-y-2 text-sm font-medium" htmlFor="marks-exam">
          <span className="block">Exam</span>
          <select
            className={selectClassName}
            disabled={exams.length === 0}
            id="marks-exam"
            onChange={(event) => setSelectedExamId(event.target.value || null)}
            value={examId ?? ""}
          >
            <option value="">Choose an exam</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.class.name} — {exam.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? <LoadingState label="Loading exams" /> : null}
      {loadError ? <ErrorState description={messageOf(loadError, "Please try again.")} title="Exams could not be loaded" /> : null}
      {!loading && !loadError ? renderSheets() : null}
    </section>
  );
};

export { MarksManagement };

"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listSemesters } from "@/features/exams/client/exam-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { getConductOverview, type ConductSheetKey } from "./conduct-api";
import { ConductSheetPanel } from "./conduct-sheet-panel";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

const description = "Class teachers give each student a conduct grade (A–D) every semester. It is shown on the report card.";

// Conduct grades (Phase 7 step 7 part 2): pick a semester, then a section.
const ConductManagement = () => {
  const { accessToken, assignedBranches, csrfToken } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string | null>(null);
  const [openSheet, setOpenSheet] = useState<ConductSheetKey | null>(null);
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

  const semestersQuery = useQuery({
    enabled: ready && academicYearId !== null,
    queryKey: queryKeys.exams.semesters(branchId ?? "", academicYearId ?? ""),
    queryFn: () => listSemesters(branchId ?? "", academicYearId ?? "", accessToken ?? ""),
  });
  const semesters = [...(semestersQuery.data?.data ?? [])].sort((a, b) => a.sequence - b.sequence);
  const semesterId =
    selectedSemesterId && semesters.some((semester) => semester.id === selectedSemesterId)
      ? selectedSemesterId
      : (semesters[0]?.id ?? null);

  const overviewQuery = useQuery({
    enabled: ready && semesterId !== null,
    queryKey: queryKeys.conduct.overview(branchId ?? "", semesterId ?? ""),
    queryFn: () => getConductOverview(branchId ?? "", semesterId ?? "", accessToken ?? ""),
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
        <PageHeader description={description} title="Conduct grades" />
        <ConductSheetPanel
          accessToken={accessToken}
          key={`${openSheet.semesterId}-${openSheet.sectionId}`}
          onBack={() => setOpenSheet(null)}
          requireCsrf={requireCsrf}
          sheetKey={openSheet}
        />
      </section>
    );
  }

  const renderSections = () => {
    if (!semesterId) {
      return (
        <EmptyState
          description="Add the semesters of this academic year in Exam setup first."
          title="No semester"
        />
      );
    }
    if (overviewQuery.isPending) return <LoadingState label="Loading sections" />;
    if (overviewQuery.isError) {
      return <ErrorState description={messageOf(overviewQuery.error, "Please try again.")} title="Sections could not be loaded" />;
    }
    const all = overviewQuery.data.data.sections;
    const mine = all.filter((entry) => entry.canEdit);
    const rows = onlyMine && mine.length > 0 && mine.length < all.length ? mine : all;
    if (rows.length === 0) {
      return <EmptyState description="Add sections for this academic year first." title="No sections" />;
    }
    return (
      <div className="space-y-3">
        {mine.length > 0 && mine.length < all.length ? (
          <label className="flex items-center gap-2 text-sm">
            <input checked={onlyMine} onChange={(event) => setOnlyMine(event.target.checked)} type="checkbox" />
            Show only the sections I grade ({mine.length})
          </label>
        ) : null}
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Class</th>
                <th className="px-4 py-3">Section</th>
                <th className="px-4 py-3">Class teacher</th>
                <th className="px-4 py-3">Graded</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((entry) => (
                <tr key={entry.section.id}>
                  <td className="px-4 py-3">{entry.class.name}</td>
                  <td className="px-4 py-3 font-medium">{entry.section.name}</td>
                  <td className="px-4 py-3">{entry.section.classTeacherName ?? "not assigned"}</td>
                  <td className="px-4 py-3">
                    {entry.graded}/{entry.students}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      disabled={entry.students === 0}
                      onClick={() => setOpenSheet({ branchId, semesterId, sectionId: entry.section.id })}
                      size="sm"
                      type="button"
                      variant={entry.canEdit && !entry.closedReason ? "default" : "outline"}
                    >
                      {entry.canEdit && !entry.closedReason ? "Give grades" : "View"}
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

  const loading = yearsQuery.isPending || (academicYearId !== null && semestersQuery.isPending);
  const loadError = yearsQuery.error ?? semestersQuery.error;

  return (
    <section className="space-y-6">
      <PageHeader description={description} title="Conduct grades" />

      <div className="grid gap-4 md:grid-cols-3">
        <label className="block space-y-2 text-sm font-medium" htmlFor="conduct-branch">
          <span className="block">Branch</span>
          <select
            className={selectClassName}
            id="conduct-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setSelectedYearId(null);
              setSelectedSemesterId(null);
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
        <label className="block space-y-2 text-sm font-medium" htmlFor="conduct-year">
          <span className="block">Academic year</span>
          <select
            className={selectClassName}
            disabled={years.length === 0}
            id="conduct-year"
            onChange={(event) => {
              setSelectedYearId(event.target.value);
              setSelectedSemesterId(null);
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
        <label className="block space-y-2 text-sm font-medium" htmlFor="conduct-semester">
          <span className="block">Semester</span>
          <select
            className={selectClassName}
            disabled={semesters.length === 0}
            id="conduct-semester"
            onChange={(event) => setSelectedSemesterId(event.target.value)}
            value={semesterId ?? ""}
          >
            {semesters.map((semester) => (
              <option key={semester.id} value={semester.id}>
                {semester.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? <LoadingState label="Loading semesters" /> : null}
      {loadError ? (
        <ErrorState description={messageOf(loadError, "Please try again.")} title="Semesters could not be loaded" />
      ) : null}
      {!loading && !loadError ? renderSections() : null}
    </section>
  );
};

export { ConductManagement };

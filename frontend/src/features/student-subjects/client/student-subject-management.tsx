"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type CellValue,
  changedStudents,
  type Grid,
  gridFrom,
  rowProblem,
  type SectionChoices,
} from "../types/student-subject.types";
import { getChoiceOptions, getSectionChoices, saveSectionChoices } from "./student-subject-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

// Student subject choice: which optional and 4th subjects each student takes.
const StudentSubjectManagement = () => {
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const queryClient = useQueryClient();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [edits, setEdits] = useState<Grid>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const ready = branchId !== null && accessToken !== null;
  const canEdit = permissionCodes.includes("students.update");

  const optionsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.studentSubjects.options(branchId ?? ""),
    queryFn: () => getChoiceOptions(branchId ?? "", accessToken ?? ""),
  });
  const sectionQuery = useQuery({
    enabled: ready && sectionId !== null,
    queryKey: queryKeys.studentSubjects.section(branchId ?? "", sectionId ?? ""),
    queryFn: () => getSectionChoices(branchId ?? "", sectionId ?? "", accessToken ?? ""),
  });

  const saveMutation = useMutation({
    mutationFn: (students: ReturnType<typeof changedStudents>) => {
      if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
      return saveSectionChoices(branchId ?? "", sectionId ?? "", { students }, accessToken ?? "", csrfToken);
    },
    onSuccess: (response) => {
      queryClient.setQueryData(queryKeys.studentSubjects.section(branchId ?? "", sectionId ?? ""), response);
      setEdits({});
      setError(null);
      setNotice("Choices saved.");
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The choices could not be saved.")),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0 || !branchId) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const years = optionsQuery.data?.data.years ?? [];
  const academicYearId = selectedYearId ?? years.find((year) => year.isCurrent)?.id ?? years[0]?.id ?? null;
  const sections = (optionsQuery.data?.data.sections ?? []).filter((section) => section.academicYearId === academicYearId);

  const renderGrid = (data: SectionChoices) => {
    if (data.subjects.length === 0) {
      return (
        <EmptyState
          description="This class has no optional or 4th subjects. Set a subject's role in Class subject assignments."
          title="Nothing to choose"
        />
      );
    }
    if (data.students.length === 0) {
      return <EmptyState description="No active students in this section." title="No students" />;
    }
    const saved = gridFrom(data.students);
    const grid: Grid = { ...saved, ...edits };
    const changes = changedStudents(data.students, grid);
    const problems = data.students
      .map((student) => ({ student, problem: rowProblem(grid[student.enrollmentId]) }))
      .filter((entry) => entry.problem !== null);

    const setCell = (enrollmentId: string, classSubjectId: string, value: CellValue) => {
      setNotice(null);
      setEdits((current) => ({
        ...current,
        [enrollmentId]: { ...(grid[enrollmentId] ?? {}), [classSubjectId]: value },
      }));
    };

    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Compulsory subjects apply to everyone and are not listed. <strong>Main</strong> counts the subject in the GPA
          like any other subject. <strong>4th</strong> makes it the 4th subject (one per student at most). A subject
          that already has marks cannot be removed.
        </p>
        {error ? <ErrorState description={error} title="Not saved" /> : null}
        {notice ? <p className="text-sm text-green-700">{notice}</p> : null}
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Roll</th>
                <th className="px-3 py-2">Student</th>
                {data.subjects.map((subject) => (
                  <th className="px-3 py-2" key={subject.classSubjectId}>
                    {subject.name}
                    {subject.role === "FOURTH" ? <span className="block normal-case">(4th only)</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.students.map((student) => {
                const row = grid[student.enrollmentId] ?? {};
                const problem = rowProblem(row);
                return (
                  <tr className={problem ? "bg-destructive/10" : undefined} key={student.enrollmentId}>
                    <td className="px-3 py-2">{student.rollNumber ?? "—"}</td>
                    <td className="px-3 py-2">
                      <p className="font-medium">{student.name}</p>
                      <p className="text-xs text-muted-foreground">{problem ?? student.studentNumber}</p>
                    </td>
                    {data.subjects.map((subject) => {
                      const marked = student.markedClassSubjectIds.includes(subject.classSubjectId);
                      const value = row[subject.classSubjectId] ?? "";
                      return (
                        <td className="px-3 py-2" key={subject.classSubjectId}>
                          <select
                            aria-label={`${subject.name} for ${student.name}`}
                            className={selectClassName}
                            disabled={!canEdit}
                            onChange={(event) =>
                              setCell(student.enrollmentId, subject.classSubjectId, event.target.value as CellValue)
                            }
                            value={value}
                          >
                            <option disabled={marked && value !== ""} value="">
                              —
                            </option>
                            {subject.role === "OPTIONAL" ? <option value="OPTIONAL">Main</option> : null}
                            <option value="FOURTH">4th</option>
                          </select>
                          {marked ? <span className="text-xs text-muted-foreground">has marks</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {canEdit ? (
          <div className="flex items-center gap-3">
            <Button
              disabled={changes.length === 0 || problems.length > 0 || saveMutation.isPending}
              onClick={() => saveMutation.mutate(changes)}
              type="button"
            >
              {saveMutation.isPending ? "Saving…" : `Save${changes.length > 0 ? ` (${changes.length})` : ""}`}
            </Button>
            {changes.length > 0 ? (
              <Button onClick={() => setEdits({})} type="button" variant="outline">
                Undo changes
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  const renderBody = () => {
    if (optionsQuery.isPending) return <LoadingState label="Loading sections" />;
    if (optionsQuery.isError) {
      return <ErrorState description={messageOf(optionsQuery.error, "Please try again.")} title="Sections could not be loaded" />;
    }
    if (!sectionId) {
      return <EmptyState description="Choose a class section." title="Choose a section" />;
    }
    if (sectionQuery.isPending) return <LoadingState label="Loading students" />;
    if (sectionQuery.isError) {
      return <ErrorState description={messageOf(sectionQuery.error, "Please try again.")} title="Students could not be loaded" />;
    }
    return renderGrid(sectionQuery.data.data);
  };

  const pick = (change: () => void) => {
    change();
    setEdits({});
    setError(null);
    setNotice(null);
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Choose the optional and 4th subjects each student takes. Mark sheets and results use these choices."
        title="Subject choice"
      />
      <div className="grid gap-4 md:grid-cols-3">
        <label className="block space-y-2 text-sm font-medium" htmlFor="choice-branch">
          <span className="block">Branch</span>
          <select
            className={selectClassName}
            id="choice-branch"
            onChange={(event) =>
              pick(() => {
                setSelectedBranchId(event.target.value);
                setSelectedYearId(null);
                setSectionId(null);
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
        <label className="block space-y-2 text-sm font-medium" htmlFor="choice-year">
          <span className="block">Academic year</span>
          <select
            className={selectClassName}
            disabled={years.length === 0}
            id="choice-year"
            onChange={(event) =>
              pick(() => {
                setSelectedYearId(event.target.value);
                setSectionId(null);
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
        <label className="block space-y-2 text-sm font-medium" htmlFor="choice-section">
          <span className="block">Class and section</span>
          <select
            className={selectClassName}
            disabled={sections.length === 0}
            id="choice-section"
            onChange={(event) => pick(() => setSectionId(event.target.value || null))}
            value={sectionId ?? ""}
          >
            <option value="">Choose a section</option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.class.name} — {section.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {renderBody()}
    </section>
  );
};

export { StudentSubjectManagement };

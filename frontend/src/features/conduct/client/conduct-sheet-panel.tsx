"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type ConductEntry,
  type ConductForm,
  type ConductGrade,
  type ConductSheet,
  conductGrades,
  entryFrom,
  formFrom,
  gradeLabels,
  sameEntry,
} from "../types/conduct.types";
import { type ConductSheetKey, getConductSheet, saveConductSheet } from "./conduct-api";

const messageOf = (error: unknown, fallback: string): string => {
  if (!(error instanceof ApiError)) return fallback;
  // CONDUCT_INVALID lists the rows the server refused.
  const details = error.details;
  if (Array.isArray(details) && details.length > 0) {
    const first = details[0] as { message?: string };
    return `${error.message}: ${first.message ?? ""}`;
  }
  return error.message;
};

const selectClassName =
  "h-9 border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

type Props = Readonly<{
  sheetKey: ConductSheetKey;
  accessToken: string;
  requireCsrf: () => string;
  onBack: () => void;
}>;

const ConductSheetPanel = ({ sheetKey, accessToken, requireCsrf, onBack }: Props) => {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.conduct.sheet(sheetKey.branchId, sheetKey.semesterId, sheetKey.sectionId);
  const [forms, setForms] = useState<Record<string, ConductForm>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sheetQuery = useQuery({ queryKey, queryFn: () => getConductSheet(sheetKey, accessToken) });

  const saveMutation = useMutation({
    mutationFn: (entries: ConductEntry[]) => saveConductSheet(sheetKey, entries, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      queryClient.setQueryData(queryKey, { data: response.data });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.conduct.overview(sheetKey.branchId, sheetKey.semesterId),
      });
      setForms({});
      setError(null);
      setNotice("Conduct grades saved.");
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The grades could not be saved.")),
  });

  if (sheetQuery.isPending) return <LoadingState label="Loading conduct sheet" />;
  if (sheetQuery.isError) {
    return <ErrorState description={messageOf(sheetQuery.error, "Please try again.")} title="Conduct sheet could not be loaded" />;
  }
  const sheet: ConductSheet = sheetQuery.data.data;
  const editable = sheet.canEdit && sheet.closedReason === null;

  const formOf = (studentId: string): ConductForm => {
    const row = sheet.rows.find((entry) => entry.studentId === studentId);
    return forms[studentId] ?? (row ? formFrom(row) : { grade: "", remarks: "" });
  };
  const setForm = (studentId: string, change: Partial<ConductForm>) =>
    setForms((current) => ({ ...current, [studentId]: { ...formOf(studentId), ...change } }));

  const changed = sheet.rows.flatMap((row) => {
    if (!forms[row.studentId]) return [];
    const entry = entryFrom(row.studentId, formOf(row.studentId));
    return typeof entry === "string" || !sameEntry(row, entry) ? [{ row, entry }] : [];
  });
  const firstProblem = changed.find((item) => typeof item.entry === "string");
  const unsaved = changed.length > 0;
  const ungraded = sheet.rows.filter((row) => formOf(row.studentId).grade === "");

  const save = () => {
    if (firstProblem) {
      setError(`${firstProblem.row.name}: ${firstProblem.entry as string}`);
      return;
    }
    setNotice(null);
    saveMutation.mutate(changed.map((item) => item.entry as ConductEntry));
  };

  // Gives every student without a grade the chosen grade (not saved yet).
  const fillEmpty = (grade: ConductGrade) =>
    setForms((current) => {
      const next = { ...current };
      for (const row of ungraded) next[row.studentId] = { ...formOf(row.studentId), grade };
      return next;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Button onClick={onBack} size="sm" type="button" variant="outline">
            ← All sections
          </Button>
          <h2 className="text-lg font-semibold">
            Conduct — {sheet.class.name}, section {sheet.section.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            {sheet.semester.name} · class teacher {sheet.section.classTeacherName ?? "not assigned"} · {sheet.graded}/
            {sheet.students} graded
          </p>
          <p className="text-xs text-muted-foreground">
            {conductGrades.map((grade) => `${grade} = ${gradeLabels[grade]}`).join(" · ")}
          </p>
        </div>
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            {ungraded.length > 0 ? (
              <label className="flex items-center gap-2 text-sm">
                Give everyone without a grade
                <select
                  className={selectClassName}
                  onChange={(event) => {
                    if (event.target.value) fillEmpty(event.target.value as ConductGrade);
                    event.target.value = "";
                  }}
                  value=""
                >
                  <option value="">—</option>
                  {conductGrades.map((grade) => (
                    <option key={grade} value={grade}>
                      {grade}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <Button disabled={saveMutation.isPending || !unsaved} onClick={save} type="button">
              {saveMutation.isPending ? "Saving…" : "Save grades"}
            </Button>
          </div>
        ) : null}
      </div>

      {sheet.closedReason ? (
        <p className="border border-border bg-muted/50 p-3 text-sm">{sheet.closedReason}</p>
      ) : !sheet.canEdit ? (
        <p className="border border-border bg-muted/50 p-3 text-sm">
          Only the class teacher of this section (or an exam controller) can change these grades.
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}

      {sheet.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No active students in this section.</p>
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Roll</th>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Grade</th>
                <th className="px-3 py-2">Remarks</th>
                <th className="px-3 py-2">Last saved by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sheet.rows.map((row) => {
                const form = formOf(row.studentId);
                const entry = entryFrom(row.studentId, form);
                const problem = typeof entry === "string" ? entry : null;
                return (
                  <tr className={problem ? "bg-destructive/10" : undefined} key={row.studentId}>
                    <td className="px-3 py-2">{row.rollNumber ?? "—"}</td>
                    <td className="px-3 py-2">
                      <p className="font-medium">{row.name}</p>
                      <p className="text-xs text-muted-foreground">{row.studentNumber}</p>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`Conduct grade of ${row.name}`}
                        className={selectClassName}
                        disabled={!editable}
                        onChange={(event) => setForm(row.studentId, { grade: event.target.value as ConductGrade | "" })}
                        value={form.grade}
                      >
                        <option value="">—</option>
                        {conductGrades.map((grade) => (
                          <option key={grade} value={grade}>
                            {grade} — {gradeLabels[grade]}
                          </option>
                        ))}
                      </select>
                      {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label={`Remarks for ${row.name}`}
                        className="w-56"
                        disabled={!editable}
                        maxLength={200}
                        onChange={(event) => setForm(row.studentId, { remarks: event.target.value })}
                        value={form.remarks}
                      />
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {row.enteredByName ? `${row.enteredByName}, ${row.updatedAt?.slice(0, 10) ?? ""}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editable && unsaved ? <p className="text-sm text-muted-foreground">You have unsaved changes.</p> : null}
    </div>
  );
};

export { ConductSheetPanel };

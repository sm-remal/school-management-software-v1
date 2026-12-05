"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBlob } from "@/features/academic-content/client/academic-content-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { loadPrintHeader } from "@/features/organization/client/print-header";
import { printedOn, printPage } from "@/lib/client/print-window";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { markSheetCsv, markSheetFileName, markSheetHtml } from "../types/mark-sheet.print";
import {
  entryFrom,
  type MarkEntry,
  type MarkSheet,
  type RowForm,
  rowFormFrom,
  roleLabels,
  sameEntry,
  statusLabels,
  statusStyles,
  totalOf,
} from "../types/marks.types";
import { changeMarkSheet, getMarkSheet, type SheetAction, type SheetKey, saveMarkSheet } from "./marks-api";

const messageOf = (error: unknown, fallback: string): string => {
  if (!(error instanceof ApiError)) return fallback;
  // MARKS_INVALID lists the rows the server refused.
  const details = error.details;
  if (Array.isArray(details) && details.length > 0) {
    const first = details[0] as { message?: string };
    return `${error.message}: ${first.message ?? ""}`;
  }
  return error.message;
};

type Props = Readonly<{
  sheetKey: SheetKey;
  accessToken: string;
  requireCsrf: () => string;
  onBack: () => void;
}>;

const MarkSheetPanel = ({ sheetKey, accessToken, requireCsrf, onBack }: Props) => {
  const queryClient = useQueryClient();
  const { assignedBranches } = useAuth();
  const queryKey = queryKeys.marks.sheet(sheetKey.branchId, sheetKey.examId, sheetKey.sectionId, sheetKey.subjectId);
  const [forms, setForms] = useState<Record<string, RowForm>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<"return" | "unlock" | null>(null);
  const [reason, setReason] = useState("");

  const sheetQuery = useQuery({ queryKey, queryFn: () => getMarkSheet(sheetKey, accessToken) });

  const applied = async (sheet: MarkSheet, message: string) => {
    queryClient.setQueryData(queryKey, { data: sheet });
    await queryClient.invalidateQueries({ queryKey: queryKeys.marks.overview(sheetKey.branchId, sheetKey.examId) });
    setForms({});
    setError(null);
    setNotice(message);
  };

  const saveMutation = useMutation({
    mutationFn: (entries: MarkEntry[]) => saveMarkSheet(sheetKey, entries, accessToken, requireCsrf()),
    onSuccess: (response) => applied(response.data, "Marks saved."),
    onError: (mutationError) => setError(messageOf(mutationError, "The marks could not be saved.")),
  });
  const actionMutation = useMutation({
    mutationFn: (input: { action: SheetAction; reason: string | null }) =>
      changeMarkSheet(sheetKey, input.action, input.reason, accessToken, requireCsrf()),
    onSuccess: async (response, input) => {
      setReasonFor(null);
      setReason("");
      const messages: Record<SheetAction, string> = {
        submit: "Submitted to the class teacher.",
        lock: "Verified and locked.",
        return: "Returned to the subject teacher.",
        unlock: "Unlocked. The subject teacher can change the marks again.",
      };
      await applied(response.data, messages[input.action]);
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The sheet could not be changed.")),
  });

  if (sheetQuery.isPending) return <LoadingState label="Loading mark sheet" />;
  if (sheetQuery.isError) {
    return <ErrorState description={messageOf(sheetQuery.error, "Please try again.")} title="Mark sheet could not be loaded" />;
  }
  const sheet = sheetQuery.data.data;
  const editable =
    sheet.canEnter && sheet.closedReason === null && (sheet.status === "NOT_STARTED" || sheet.status === "DRAFT");
  const hasMcq = sheet.mcqFullMarks !== null;

  const formOf = (studentId: string): RowForm => {
    const row = sheet.rows.find((entry) => entry.studentId === studentId);
    return forms[studentId] ?? (row ? rowFormFrom(row) : { cq: "", mcq: "", isAbsent: false, remarks: "" });
  };
  const setForm = (studentId: string, change: Partial<RowForm>) =>
    setForms((current) => ({ ...current, [studentId]: { ...formOf(studentId), ...change } }));

  // Rows that changed since the last save.
  const changed = sheet.rows.flatMap((row) => {
    if (!forms[row.studentId]) return [];
    const entry = entryFrom(row.studentId, formOf(row.studentId), sheet);
    return typeof entry === "string" || !sameEntry(row, entry) ? [{ row, entry }] : [];
  });
  const firstProblem = changed.find((item) => typeof item.entry === "string");
  const unsaved = changed.length > 0;

  const save = () => {
    if (firstProblem) {
      setError(`${firstProblem.row.name}: ${firstProblem.entry as string}`);
      return;
    }
    setNotice(null);
    saveMutation.mutate(changed.map((item) => item.entry as MarkEntry));
  };
  const run = (action: SheetAction, withReason: string | null = null) => {
    setNotice(null);
    actionMutation.mutate({ action, reason: withReason });
  };
  const busy = saveMutation.isPending || actionMutation.isPending;
  const missing = sheet.students - sheet.entered;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Button onClick={onBack} size="sm" type="button" variant="outline">
            ← All sheets
          </Button>
          <h2 className="text-lg font-semibold">
            {sheet.subject.name}
            {roleLabels[sheet.subject.role] ? ` (${roleLabels[sheet.subject.role]})` : ""} — {sheet.exam.className},
            section {sheet.section.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            {sheet.exam.name} · exam date {sheet.examDate ?? "not set"} · CQ {sheet.cqFullMarks}
            {hasMcq ? ` + MCQ ${sheet.mcqFullMarks}` : ""} = {sheet.fullMarks}, pass {sheet.passMarks} · class teacher{" "}
            {sheet.section.classTeacherName ?? "not assigned"}
          </p>
          <p className="text-sm">
            <span className={`px-2 py-0.5 text-xs ${statusStyles[sheet.status]}`}>{statusLabels[sheet.status]}</span>{" "}
            {sheet.entered}/{sheet.students} entered{sheet.absent > 0 ? `, ${sheet.absent} absent` : ""}
            {sheet.status === "LOCKED" && sheet.verifiedByName
              ? ` · locked by ${sheet.verifiedByName} on ${sheet.lockedAt?.slice(0, 10)}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable ? (
            <>
              <Button disabled={busy || !unsaved} onClick={save} type="button">
                {saveMutation.isPending ? "Saving…" : "Save marks"}
              </Button>
              <Button
                disabled={busy || unsaved || sheet.status !== "DRAFT" || missing > 0}
                onClick={() => run("submit")}
                title={missing > 0 ? `${missing} student(s) still have no marks` : undefined}
                type="button"
                variant="outline"
              >
                Submit to class teacher
              </Button>
            </>
          ) : null}
          {sheet.canLock && sheet.status === "SUBMITTED" ? (
            <>
              <Button disabled={busy} onClick={() => run("lock")} type="button">
                Verify and lock
              </Button>
              <Button disabled={busy} onClick={() => setReasonFor("return")} type="button" variant="outline">
                Return
              </Button>
            </>
          ) : null}
          {sheet.canUnlock && sheet.status === "LOCKED" ? (
            <Button disabled={busy} onClick={() => setReasonFor("unlock")} type="button" variant="outline">
              Unlock
            </Button>
          ) : null}
          {sheet.rows.length > 0 ? (
            <>
              <Button
                disabled={unsaved}
                onClick={() => {
                  const branchName = assignedBranches.find((branch) => branch.id === sheetKey.branchId)?.name ?? "";
                  printPage("mark sheet", async () =>
                    markSheetHtml(sheet, await loadPrintHeader(accessToken), branchName, printedOn()),
                  ).catch((caught: unknown) => {
                    setNotice(null);
                    setError(messageOf(caught, "The mark sheet could not be printed."));
                  });
                }}
                title={unsaved ? "Save the marks first" : undefined}
                type="button"
                variant="outline"
              >
                Print
              </Button>
              <Button
                disabled={unsaved}
                onClick={() =>
                  saveBlob(new Blob([markSheetCsv(sheet)], { type: "text/csv;charset=utf-8" }), markSheetFileName(sheet))
                }
                title={unsaved ? "Save the marks first" : undefined}
                type="button"
                variant="outline"
              >
                Download CSV
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {sheet.canEnter && sheet.closedReason ? (
        <p className="border border-border bg-muted/50 p-3 text-sm">{sheet.closedReason}</p>
      ) : null}
      {sheet.status === "SUBMITTED" && sheet.canEnter && !sheet.canLock ? (
        <p className="border border-border bg-muted/50 p-3 text-sm">
          Waiting for the class teacher. They can lock the sheet or return it to you.
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      {notice ? <p className="text-sm text-green-700">{notice}</p> : null}

      {reasonFor ? (
        <form
          className="space-y-3 border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim().length >= 3) run(reasonFor, reason.trim());
          }}
        >
          <label className="block space-y-2 text-sm font-medium" htmlFor="marks-reason">
            <span>
              {reasonFor === "return"
                ? "Why are you returning the sheet? The subject teacher will see this in the history."
                : "Why are you unlocking the sheet? This is kept in the history."}
            </span>
            <Input id="marks-reason" onChange={(event) => setReason(event.target.value)} value={reason} />
          </label>
          <div className="flex gap-2">
            <Button disabled={busy || reason.trim().length < 3} type="submit">
              {reasonFor === "return" ? "Return sheet" : "Unlock sheet"}
            </Button>
            <Button onClick={() => setReasonFor(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {sheet.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {sheet.subject.role === "COMPULSORY"
            ? "No active students in this section."
            : "No student in this section has chosen this subject."}
        </p>
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Roll</th>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">CQ ({sheet.cqFullMarks})</th>
                {hasMcq ? <th className="px-3 py-2">MCQ ({sheet.mcqFullMarks})</th> : null}
                <th className="px-3 py-2">Absent</th>
                <th className="px-3 py-2">Total</th>
                <th className="px-3 py-2">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sheet.rows.map((row) => {
                const form = formOf(row.studentId);
                const entry = entryFrom(row.studentId, form, sheet);
                const total = form.isAbsent ? null : totalOf(entry);
                const problem = typeof entry === "string" ? entry : null;
                const failing = total !== null && total < sheet.passMarks;
                return (
                  <tr className={problem ? "bg-destructive/10" : undefined} key={row.studentId}>
                    <td className="px-3 py-2">{row.rollNumber ?? "—"}</td>
                    <td className="px-3 py-2">
                      <p className="font-medium">{row.name}</p>
                      <p className="text-xs text-muted-foreground">{row.studentNumber}</p>
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label={`CQ marks of ${row.name}`}
                        className="w-20"
                        disabled={!editable || form.isAbsent}
                        inputMode="decimal"
                        onChange={(event) => setForm(row.studentId, { cq: event.target.value })}
                        value={form.isAbsent ? "" : form.cq}
                      />
                    </td>
                    {hasMcq ? (
                      <td className="px-3 py-2">
                        <Input
                          aria-label={`MCQ marks of ${row.name}`}
                          className="w-20"
                          disabled={!editable || form.isAbsent}
                          inputMode="decimal"
                          onChange={(event) => setForm(row.studentId, { mcq: event.target.value })}
                          value={form.isAbsent ? "" : form.mcq}
                        />
                      </td>
                    ) : null}
                    <td className="px-3 py-2">
                      <input
                        aria-label={`${row.name} was absent`}
                        checked={form.isAbsent}
                        disabled={!editable}
                        onChange={(event) => setForm(row.studentId, { isAbsent: event.target.checked })}
                        type="checkbox"
                      />
                    </td>
                    <td className={`px-3 py-2 font-medium ${failing ? "text-destructive" : ""}`}>
                      {form.isAbsent ? "Absent" : (total ?? "—")}
                      {problem ? <p className="text-xs font-normal text-destructive">{problem}</p> : null}
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label={`Remarks for ${row.name}`}
                        className="w-40"
                        disabled={!editable}
                        maxLength={200}
                        onChange={(event) => setForm(row.studentId, { remarks: event.target.value })}
                        value={form.remarks}
                      />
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

export { MarkSheetPanel };

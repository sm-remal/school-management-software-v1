"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { listExams } from "@/features/exams/client/exam-api";
import { Field, messageOf, type PanelSession, selectClassName } from "@/features/exams/client/exam-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { duesLabel } from "../types/exam-due.types";
import { DuesWaiverList } from "./dues-waiver-list";
import { getAdmitCards, printAdmitCards } from "./exam-due-api";

const printable = new Set(["SCHEDULED", "ONGOING"]);

// Admit cards (Phase 8 step 7): one exam's students with their dues; cards
// print two to an A4 page for students with no dues or a waiver.
const AdmitCardPanel = ({ session }: Readonly<{ session: PanelSession }>) => {
  const { branchId, academicYearId, accessToken, requireCsrf, canUpdate } = session;
  const queryClient = useQueryClient();
  const [examId, setExamId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const filters = { academicYearId };
  const examsQuery = useQuery({
    queryKey: queryKeys.exams.list(branchId, filters),
    queryFn: () => listExams(branchId, filters, accessToken),
  });
  const sheetQuery = useQuery({
    enabled: examId !== "",
    queryKey: queryKeys.examDues.admitCards(branchId, examId),
    queryFn: () => getAdmitCards(branchId, examId, accessToken),
  });
  const exams = (examsQuery.data?.data ?? []).filter((exam) => exam.status !== "CANCELLED");
  const sheet = sheetQuery.data?.data;
  const sections = [
    ...new Map(
      (sheet?.students ?? [])
        .filter((row) => row.sectionId)
        .map((row) => [row.sectionId as string, row.sectionName ?? ""]),
    ),
  ];
  const rows = (sheet?.students ?? []).filter((row) => !sectionId || row.sectionId === sectionId);
  const canPrint = canUpdate && sheet !== undefined && printable.has(sheet.exam.status);
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.examDues.admitCards(branchId, examId) });

  const print = (studentIds?: readonly string[]) => {
    setNotice(null);
    setError(null);
    setBusy(true);
    printAdmitCards(
      branchId,
      examId,
      studentIds ? { studentIds } : sectionId ? { sectionId } : {},
      accessToken,
      requireCsrf(),
    )
      .then((issued) => {
        const left = issued.skipped.map((row) => `${row.name}${row.rollNumber ? ` (roll ${row.rollNumber})` : ""}`);
        setNotice(
          `${issued.printed.length} admit card(s) sent to print.${left.length > 0 ? ` Not printed (unpaid fees): ${left.join(", ")}.` : ""}`,
        );
        return refresh();
      })
      .catch((printError: unknown) => setError(messageOf(printError, "The admit cards could not be printed.")))
      .finally(() => setBusy(false));
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="admit-exam" label="Exam">
          <select
            className={selectClassName}
            id="admit-exam"
            onChange={(event) => {
              setExamId(event.target.value);
              setSectionId("");
              setNotice(null);
            }}
            value={examId}
          >
            <option value="">Choose an exam</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.class.name} — {exam.name} ({exam.status.toLowerCase()})
              </option>
            ))}
          </select>
        </Field>
        <Field id="admit-section" label="Section">
          <select
            className={selectClassName}
            disabled={sections.length === 0}
            id="admit-section"
            onChange={(event) => setSectionId(event.target.value)}
            value={sectionId}
          >
            <option value="">All sections</option>
            {sections.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {examsQuery.isError ? (
        <ErrorState description={messageOf(examsQuery.error, "Please try again.")} title="Exams could not be loaded" />
      ) : null}
      {examId === "" ? <EmptyState description="Choose an exam to see its admit cards." title="No exam chosen" /> : null}
      {sheetQuery.isPending && examId !== "" ? <LoadingState label="Loading admit cards" /> : null}
      {sheetQuery.isError ? (
        <ErrorState description={messageOf(sheetQuery.error, "Please try again.")} title="Admit cards could not be loaded" />
      ) : null}
      {error ? <ErrorState description={error} title="Not printed" /> : null}
      {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p> : null}
      {sheet ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>
              {sheet.counts.students} student(s): {sheet.counts.clear} with no dues, {sheet.counts.waived} waived,{" "}
              <span className={sheet.counts.withheld > 0 ? "font-medium text-destructive" : undefined}>
                {sheet.counts.withheld} withheld
              </span>{" "}
              (fees up to {sheet.exam.month ?? "—"}); {sheet.counts.issued} card(s) issued.
            </p>
            {canUpdate ? (
              <Button disabled={!canPrint || busy || rows.length === 0} onClick={() => print()} type="button">
                Print admit cards{sectionId ? " (this section)" : ""}
              </Button>
            ) : null}
          </div>
          {printable.has(sheet.exam.status) ? null : (
            <p className="text-sm text-muted-foreground">Admit cards are printed once the exam is scheduled.</p>
          )}
          {sheet.routine.every((entry) => entry.date === null) ? (
            <p className="text-sm text-muted-foreground">Give the exam routine its dates before printing.</p>
          ) : null}
          <DuesWaiverList
            branchId={branchId}
            kind="ADMIT_CARD"
            onChanged={refresh}
            rows={rows.map((row) => ({ ...row, section: row.sectionName }))}
            target={{ examId }}
            title="Admit cards held back for unpaid fees"
          />
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Section</th>
                  <th className="px-3 py-2">Roll</th>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Fees</th>
                  <th className="px-3 py-2">Card no.</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={row.studentId}>
                    <td className="px-3 py-2">{row.sectionName ?? "—"}</td>
                    <td className="px-3 py-2">{row.rollNumber ?? "—"}</td>
                    <td className="px-3 py-2">
                      {row.name}
                      <span className="block text-xs text-muted-foreground">
                        {row.studentNumber}
                        {row.hasPhoto ? "" : " · no photo"}
                      </span>
                    </td>
                    <td className={`px-3 py-2 ${row.dues.withheld ? "text-destructive" : ""}`}>
                      {duesLabel(row.dues) || "Clear"}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{row.cardNumber ?? "—"}</td>
                    <td className="px-3 py-2 text-right">
                      {canUpdate ? (
                        <Button
                          disabled={!canPrint || busy || row.dues.withheld}
                          onClick={() => print([row.studentId])}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Card
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
};

export { AdmitCardPanel };

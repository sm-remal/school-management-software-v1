"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { describeReason, type HolidayReason } from "@/features/holidays/types/holiday.types";
import { ApiError } from "@/lib/shared/api-error";
import {
  type AttendanceSheet,
  type AttendanceStatus,
  attendanceStatuses,
  statusLabels,
} from "../types/attendance.types";
import { saveAttendanceSheet } from "./attendance-api";

type DraftRow = { status: AttendanceStatus; remarks: string };

const isStatus = (value: string): value is AttendanceStatus =>
  (attendanceStatuses as readonly string[]).includes(value);

// New rows start as Present, so only exceptions need a click. A student on
// approved leave that day starts as Leave.
const initialDraft = (sheet: AttendanceSheet): Record<string, DraftRow> =>
  Object.fromEntries(
    sheet.students.map((student) => [
      student.studentId,
      {
        status:
          student.record && isStatus(student.record.status)
            ? student.record.status
            : student.record === null && student.approvedLeave
              ? "LEAVE"
              : "PRESENT",
        remarks: student.record?.remarks ?? "",
      },
    ]),
  );

const countDraft = (draft: Record<string, DraftRow>) => {
  const values = Object.values(draft);
  return Object.fromEntries(
    attendanceStatuses.map((status) => [status, values.filter((row) => row.status === status).length]),
  ) as Record<AttendanceStatus, number>;
};

type AttendanceSheetEditorProps = Readonly<{
  sheet: AttendanceSheet;
  branchId: string;
  accessToken: string;
  canCreate: boolean;
  canUpdate: boolean;
  requireCsrf: () => string;
  onSaved: (sheet: AttendanceSheet) => void;
}>;

const AttendanceSheetEditor = ({
  sheet,
  branchId,
  accessToken,
  canCreate,
  canUpdate,
  requireCsrf,
  onSaved,
}: AttendanceSheetEditorProps) => {
  const [draft, setDraft] = useState<Record<string, DraftRow>>(() => initialDraft(sheet));
  const [error, setError] = useState<string | null>(null);
  const [holidayPrompt, setHolidayPrompt] = useState<readonly HolidayReason[] | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const hasRecords = sheet.students.some((student) => student.record !== null);
  // Saved rows are corrections and need attendance.update; new rows need create.
  const rowEditable = (recorded: boolean) => (recorded ? canUpdate : canCreate) && !sheet.isFuture;

  const saveMutation = useMutation({
    mutationFn: (confirmHoliday: boolean) =>
      saveAttendanceSheet(
        branchId,
        {
          sectionId: sheet.section.id,
          date: sheet.date,
          confirmHoliday,
          entries: sheet.students
            .filter((student) => rowEditable(student.record !== null))
            .map((student) => ({
              studentId: student.studentId,
              status: draft[student.studentId]?.status ?? "PRESENT",
              remarks: draft[student.studentId]?.remarks.trim() || null,
            })),
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: (response) => {
      setError(null);
      setHolidayPrompt(null);
      setSavedMessage(`Attendance saved for ${response.data.students.length} students.`);
      onSaved(response.data);
    },
    onError: (mutationError) => {
      setSavedMessage(null);
      if (mutationError instanceof ApiError && mutationError.code === "ATTENDANCE_ON_HOLIDAY") {
        const reasons = (mutationError.details as { reasons?: HolidayReason[] } | undefined)?.reasons ?? [];
        setHolidayPrompt(reasons);
        return;
      }
      setError(mutationError instanceof ApiError ? mutationError.message : "Attendance could not be saved.");
    },
  });

  const setRow = (studentId: string, change: Partial<DraftRow>) =>
    setDraft((current) => ({
      ...current,
      [studentId]: { ...(current[studentId] ?? { status: "PRESENT", remarks: "" }), ...change },
    }));

  const counts = countDraft(draft);
  const editableCount = sheet.students.filter((student) => rowEditable(student.record !== null)).length;

  return (
    <div className="space-y-4">
      {sheet.holiday.isHoliday ? (
        <div className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="status">
          <strong>Holiday:</strong> {sheet.holiday.reasons.map(describeReason).join(", ")}. Attendance is usually
          not taken today; you will be asked to confirm.
        </div>
      ) : null}
      {sheet.isFuture ? (
        <p className="border border-border bg-muted/40 p-3 text-sm">Attendance cannot be taken for a future date.</p>
      ) : null}
      {hasRecords && !canUpdate ? (
        <p className="border border-border bg-muted/40 p-3 text-sm">
          Attendance for this day is already saved. Changing it needs the attendance update permission.
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Attendance not saved" /> : null}
      {savedMessage ? (
        <p className="border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
          {savedMessage}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-sm">
          {attendanceStatuses.map((status) => (
            <span className={`border px-2 py-1 ${statusLabels[status].className}`} key={status}>
              {statusLabels[status].long}: {counts[status]}
            </span>
          ))}
          <span className="border border-border px-2 py-1">Total: {sheet.students.length}</span>
          {sheet.summary.unmarked > 0 && hasRecords ? (
            <span className="border border-border px-2 py-1 text-muted-foreground">
              Not yet saved: {sheet.summary.unmarked}
            </span>
          ) : null}
        </div>
        {editableCount > 0 ? (
          <Button
            onClick={() =>
              setDraft((current) =>
                Object.fromEntries(
                  Object.entries(current).map(([id, row]) => [
                    id,
                    rowEditable(sheet.students.find((s) => s.studentId === id)?.record != null)
                      ? { ...row, status: "PRESENT" as const }
                      : row,
                  ]),
                ),
              )
            }
            size="sm"
            type="button"
            variant="outline"
          >
            Mark all present
          </Button>
        ) : null}
      </div>

      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Roll</th>
              <th className="px-3 py-3">Student</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Remarks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sheet.students.map((student) => {
              const row = draft[student.studentId] ?? { status: "PRESENT", remarks: "" };
              const editable = rowEditable(student.record !== null);
              return (
                <tr key={student.studentId}>
                  <td className="px-3 py-2">{student.rollNumber ?? "—"}</td>
                  <td className="px-3 py-2">
                    <span className="block font-medium">{student.fullName}</span>
                    <span className="text-xs text-muted-foreground">
                      {student.studentNumber}
                      {student.record ? "" : " · not saved yet"}
                    </span>
                    {student.approvedLeave ? (
                      <span className="mt-1 block w-fit border border-blue-300 bg-blue-50 px-1.5 text-xs text-blue-900">
                        On approved leave: {student.approvedLeave.reason}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <div aria-label={`Status for ${student.fullName}`} className="flex gap-1" role="radiogroup">
                      {attendanceStatuses.map((status) => {
                        const selected = row.status === status;
                        return (
                          <button
                            aria-checked={selected}
                            className={`h-8 min-w-9 border px-2 text-xs font-semibold disabled:opacity-60 ${
                              selected ? statusLabels[status].className : "border-border bg-background"
                            }`}
                            disabled={!editable}
                            key={status}
                            onClick={() => setRow(student.studentId, { status })}
                            role="radio"
                            title={statusLabels[status].long}
                            type="button"
                          >
                            {statusLabels[status].short}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      aria-label={`Remarks for ${student.fullName}`}
                      className="h-8 min-w-40"
                      disabled={!editable}
                      maxLength={200}
                      onChange={(event) => setRow(student.studentId, { remarks: event.target.value })}
                      value={row.remarks}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {holidayPrompt ? (
        <div className="space-y-3 border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alertdialog">
          <p>
            <strong>{sheet.date}</strong> is a holiday ({holidayPrompt.map(describeReason).join(", ")}). Save
            attendance anyway?
          </p>
          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} onClick={() => saveMutation.mutate(true)} size="sm" type="button">
              Yes, save anyway
            </Button>
            <Button onClick={() => setHolidayPrompt(null)} size="sm" type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {editableCount > 0 ? (
        <Button
          className="bg-green-600 text-white hover:bg-green-700"
          disabled={saveMutation.isPending || holidayPrompt !== null}
          onClick={() => saveMutation.mutate(false)}
          type="button"
        >
          {saveMutation.isPending ? "Saving…" : hasRecords ? "Save changes" : "Save attendance"}
        </Button>
      ) : null}
    </div>
  );
};

export { AttendanceSheetEditor, countDraft, initialDraft };

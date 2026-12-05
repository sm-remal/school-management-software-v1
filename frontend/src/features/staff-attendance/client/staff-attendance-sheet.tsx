"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { attendanceStatuses, statusLabels } from "@/features/attendance/types/attendance.types";
import { describeReason, type HolidayReason } from "@/features/holidays/types/holiday.types";
import { ApiError } from "@/lib/shared/api-error";
import { type EmployeeType, employeeTypeLabels, type StaffAttendanceSheet } from "../types/staff-attendance.types";
import { saveStaffAttendanceSheet } from "./staff-attendance-api";
import { applyCheckIn, attended, initialStaffDraft, type StaffDraftRow, timeError } from "./staff-draft";

type TypeFilter = "ALL" | EmployeeType;

type StaffAttendanceSheetEditorProps = Readonly<{
  sheet: StaffAttendanceSheet;
  branchId: string;
  accessToken: string;
  canCreate: boolean;
  canUpdate: boolean;
  requireCsrf: () => string;
  onSaved: (sheet: StaffAttendanceSheet) => void;
}>;

const holidayLine = (label: string, reasons: readonly HolidayReason[]) =>
  reasons.length > 0 ? `${label}: ${reasons.map(describeReason).join(", ")}` : null;

const StaffAttendanceSheetEditor = ({
  sheet,
  branchId,
  accessToken,
  canCreate,
  canUpdate,
  requireCsrf,
  onSaved,
}: StaffAttendanceSheetEditorProps) => {
  const [draft, setDraft] = useState<Record<string, StaffDraftRow>>(() => initialStaffDraft(sheet));
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [error, setError] = useState<string | null>(null);
  const [holidayPrompt, setHolidayPrompt] = useState<readonly HolidayReason[] | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const visible = sheet.employees.filter((employee) => typeFilter === "ALL" || employee.employeeType === typeFilter);
  const hasRecords = sheet.employees.some((employee) => employee.record !== null);
  // Saved rows are corrections and need staff-attendance.update; new rows need create.
  const rowEditable = (recorded: boolean) => (recorded ? canUpdate : canCreate) && !sheet.isFuture;
  const editable = visible.filter((employee) => rowEditable(employee.record !== null));
  const rowOf = (employeeId: string): StaffDraftRow =>
    draft[employeeId] ?? { status: "PRESENT", checkIn: "", checkOut: "", remarks: "" };
  const invalidTimes = editable.some((employee) => timeError(rowOf(employee.employeeId)) !== null);

  const saveMutation = useMutation({
    // Only the rows on screen are sent, so a filtered view never marks hidden people.
    mutationFn: (confirmHoliday: boolean) =>
      saveStaffAttendanceSheet(
        branchId,
        {
          date: sheet.date,
          confirmHoliday,
          entries: editable.map((employee) => {
            const row = rowOf(employee.employeeId);
            const withTimes = attended(row.status);
            return {
              employeeId: employee.employeeId,
              status: row.status,
              checkIn: withTimes && row.checkIn ? row.checkIn : null,
              checkOut: withTimes && row.checkOut ? row.checkOut : null,
              remarks: row.remarks.trim() || null,
            };
          }),
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: (response) => {
      setError(null);
      setHolidayPrompt(null);
      setSavedMessage(`Attendance saved for ${editable.length} employees.`);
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

  const setRow = (employeeId: string, change: (row: StaffDraftRow) => StaffDraftRow) =>
    setDraft((current) => ({ ...current, [employeeId]: change(rowOf(employeeId)) }));

  const counts = Object.fromEntries(
    attendanceStatuses.map((status) => [
      status,
      visible.filter((employee) => rowOf(employee.employeeId).status === status).length,
    ]),
  ) as Record<(typeof attendanceStatuses)[number], number>;

  const holidayText = [
    holidayLine("Teachers", sheet.holiday.teachers),
    holidayLine("Staff", sheet.holiday.staff),
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      {sheet.holiday.isHoliday ? (
        <div className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="status">
          <strong>Holiday</strong> — {holidayText.join("; ")}. Attendance is usually not taken; you will be asked to
          confirm.
        </div>
      ) : null}
      {sheet.isFuture ? (
        <p className="border border-border bg-muted/40 p-3 text-sm">Attendance cannot be taken for a future date.</p>
      ) : null}
      {hasRecords && !canUpdate ? (
        <p className="border border-border bg-muted/40 p-3 text-sm">
          Saved attendance can only be changed with the staff attendance update permission.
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
          <span className="border border-border px-2 py-1">Total: {visible.length}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1" role="tablist">
            {(["ALL", "TEACHER", "STAFF"] as const).map((option) => (
              <Button
                aria-selected={typeFilter === option}
                key={option}
                onClick={() => setTypeFilter(option)}
                role="tab"
                size="sm"
                type="button"
                variant={typeFilter === option ? "default" : "outline"}
              >
                {option === "ALL" ? "All" : `${employeeTypeLabels[option]}s`}
              </Button>
            ))}
          </div>
          {editable.length > 0 ? (
            <Button
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  ...Object.fromEntries(
                    editable.map((employee) => [
                      employee.employeeId,
                      { ...rowOf(employee.employeeId), status: "PRESENT" as const },
                    ]),
                  ),
                }))
              }
              size="sm"
              type="button"
              variant="outline"
            >
              Mark all present
            </Button>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Employee</th>
              <th className="px-3 py-3">Shift</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">In</th>
              <th className="px-3 py-3">Out</th>
              <th className="px-3 py-3">Remarks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {visible.map((employee) => {
              const row = rowOf(employee.employeeId);
              const canEdit = rowEditable(employee.record !== null);
              const timesEnabled = canEdit && attended(row.status);
              const rowTimeError = timeError(row);
              return (
                <tr key={employee.employeeId}>
                  <td className="px-3 py-2">
                    <span className="block font-medium">{employee.fullName}</span>
                    <span className="text-xs text-muted-foreground">
                      {employee.employeeNo} · {employeeTypeLabels[employee.employeeType]}
                      {employee.designation ? ` · ${employee.designation}` : ""}
                      {employee.record ? "" : " · not saved yet"}
                    </span>
                    {employee.approvedLeave ? (
                      <span className="mt-1 block w-fit border border-blue-300 bg-blue-50 px-1.5 text-xs text-blue-900">
                        On approved leave: {employee.approvedLeave.leaveType}
                        {employee.approvedLeave.isPaid ? "" : " (unpaid)"}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {employee.shift ? (
                      <>
                        <span className="block">{employee.shift.name}</span>
                        <span className="text-muted-foreground">
                          {employee.shift.startTime ?? "?"}–{employee.shift.endTime ?? "?"}
                          {employee.shift.lateAfter ? ` · late after ${employee.shift.lateAfter}` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">No shift</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div aria-label={`Status for ${employee.fullName}`} className="flex gap-1" role="radiogroup">
                      {attendanceStatuses.map((status) => {
                        const selected = row.status === status;
                        return (
                          <button
                            aria-checked={selected}
                            className={`h-8 min-w-9 border px-2 text-xs font-semibold disabled:opacity-60 ${
                              selected ? statusLabels[status].className : "border-border bg-background"
                            }`}
                            disabled={!canEdit}
                            key={status}
                            onClick={() => setRow(employee.employeeId, (current) => ({ ...current, status }))}
                            role="radio"
                            title={statusLabels[status].long}
                            type="button"
                          >
                            {statusLabels[status].short}
                          </button>
                        );
                      })}
                    </div>
                    {employee.record?.lateMinutes ? (
                      <span className="mt-1 block text-xs text-amber-700">
                        {employee.record.lateMinutes} min late
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      aria-label={`Check-in for ${employee.fullName}`}
                      className="h-8 w-28"
                      disabled={!timesEnabled}
                      onChange={(event) =>
                        setRow(employee.employeeId, (current) =>
                          applyCheckIn(current, event.target.value, employee.shift),
                        )
                      }
                      type="time"
                      value={timesEnabled ? row.checkIn : ""}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      aria-invalid={rowTimeError !== null}
                      aria-label={`Check-out for ${employee.fullName}`}
                      className="h-8 w-28"
                      disabled={!timesEnabled}
                      onChange={(event) =>
                        setRow(employee.employeeId, (current) => ({ ...current, checkOut: event.target.value }))
                      }
                      title={rowTimeError ?? undefined}
                      type="time"
                      value={timesEnabled ? row.checkOut : ""}
                    />
                    {rowTimeError ? <span className="mt-1 block text-xs text-destructive">{rowTimeError}</span> : null}
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      aria-label={`Remarks for ${employee.fullName}`}
                      className="h-8 min-w-40"
                      disabled={!canEdit}
                      maxLength={200}
                      onChange={(event) =>
                        setRow(employee.employeeId, (current) => ({ ...current, remarks: event.target.value }))
                      }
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

      {editable.length > 0 ? (
        <Button
          className="bg-green-600 text-white hover:bg-green-700"
          disabled={saveMutation.isPending || holidayPrompt !== null || invalidTimes}
          onClick={() => saveMutation.mutate(false)}
          type="button"
        >
          {saveMutation.isPending
            ? "Saving…"
            : `${hasRecords ? "Save changes" : "Save attendance"}${typeFilter === "ALL" ? "" : ` (${employeeTypeLabels[typeFilter]}s)`}`}
        </Button>
      ) : null}
    </div>
  );
};

export { StaffAttendanceSheetEditor };

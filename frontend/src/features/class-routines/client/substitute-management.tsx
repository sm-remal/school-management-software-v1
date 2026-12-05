"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  absenceLabel,
  dhakaToday,
  type SubstituteSlot,
  teacherOptionLabel,
} from "../types/class-routine.types";
import {
  assignSubstitute,
  getSubstituteDay,
  listSubstituteTeachers,
  removeSubstitute,
} from "./class-routine-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown, fallback: string): string => (error instanceof ApiError ? error.message : fallback);

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

type PickerProps = Readonly<{
  branchId: string;
  date: string;
  slot: SubstituteSlot;
  accessToken: string;
  requireCsrf: () => string;
  onDone: (message: string) => void;
  onCancel: () => void;
}>;

// Choose a substitute for one class. Busy or away teachers are shown, disabled, with the reason.
const SubstitutePicker = ({ branchId, date, slot, accessToken, requireCsrf, onDone, onCancel }: PickerProps) => {
  const [teacherId, setTeacherId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const teachersQuery = useQuery({
    queryKey: queryKeys.classRoutines.substituteTeachers(branchId, date, slot.routineId),
    queryFn: () => listSubstituteTeachers(branchId, date, slot.routineId, accessToken),
  });
  const assignMutation = useMutation({
    mutationFn: () =>
      assignSubstitute(branchId, { routineId: slot.routineId, date, teacherEmployeeId: teacherId }, accessToken, requireCsrf()),
    onSuccess: () => {
      const name = teachersQuery.data?.data.find((row) => row.teacher.id === teacherId)?.teacher.fullName ?? "The teacher";
      onDone(`${name} will take ${slot.class.name} (${slot.section.name}), ${slot.period.name}.`);
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The substitute could not be assigned.")),
  });

  if (teachersQuery.isPending) return <LoadingState label="Loading teachers" />;
  if (teachersQuery.isError) {
    return <ErrorState description={messageOf(teachersQuery.error, "Please try again.")} title="Teachers could not be loaded" />;
  }
  const rows = teachersQuery.data.data;
  const free = rows.filter((row) => row.available);

  return (
    <div className="space-y-2">
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <select
        aria-label={`Substitute for ${slot.class.name} ${slot.section.name}, ${slot.period.name}`}
        className={selectClassName}
        onChange={(event) => setTeacherId(event.target.value)}
        value={teacherId}
      >
        <option value="">{free.length ? "Choose a teacher" : "No teacher is free in this period"}</option>
        {rows.map((row) => (
          <option disabled={!row.available} key={row.teacher.id} value={row.teacher.id}>
            {teacherOptionLabel(row)}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <Button disabled={!teacherId || assignMutation.isPending} onClick={() => assignMutation.mutate()} size="sm" type="button">
          {assignMutation.isPending ? "Saving…" : "Assign"}
        </Button>
        <Button onClick={onCancel} size="sm" type="button" variant="outline">
          Cancel
        </Button>
      </div>
    </div>
  );
};

const SubstituteManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [date, setDate] = useState(() => dhakaToday());
  const [show, setShow] = useState<"cover" | "all">("cover");
  const [picking, setPicking] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  // UX hint only; the server checks academic-setup.update.
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const ready = branchId !== null && accessToken !== null && date !== "";

  const dayQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.classRoutines.substitutes(branchId ?? "", date),
    queryFn: () => getSubstituteDay(branchId ?? "", date, accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: queryKeys.classRoutines.substitutes(branchId ?? "", date) });
  const done = (text: string) => {
    setPicking(null);
    setMessage(text);
    setActionError(null);
    refresh();
  };

  const removeMutation = useMutation({
    mutationFn: (substituteId: string) => removeSubstitute(branchId ?? "", substituteId, accessToken ?? "", requireCsrf()),
    onSuccess: () => done("Substitute removed."),
    onError: (error) => {
      setMessage(null);
      setActionError(messageOf(error, "The substitute could not be removed."));
    },
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (assignedBranches.length === 0) {
    return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
  }

  const renderDay = (): ReactNode => {
    if (dayQuery.isPending) return <LoadingState label="Loading classes" />;
    if (dayQuery.isError) {
      return <ErrorState description={messageOf(dayQuery.error, "Please try again.")} title="Classes could not be loaded" />;
    }
    const day = dayQuery.data.data;
    if (day.isHoliday) {
      return <EmptyState description={`No classes: ${day.holidays.join(", ")}.`} title="Holiday" />;
    }
    if (day.slots.length === 0) {
      return <EmptyState description="There is no class in the routine on this day." title="No classes" />;
    }
    const rows = show === "cover" ? day.slots.filter((slot) => slot.needsCover || slot.substitute) : day.slots;
    const editable = canUpdate && day.canAssign;

    return (
      <div className="space-y-4">
        <p className="text-sm">
          {day.summary.classes} classes · <span className="font-medium">{day.summary.needsCover} need cover</span> ·{" "}
          {day.summary.covered} covered
          {day.canAssign ? null : <span className="text-muted-foreground"> · past date (read-only)</span>}
        </p>
        {day.absentTeachers.length > 0 ? (
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="text-muted-foreground">Away today:</span>
            {day.absentTeachers.map((entry) => (
              <span className="border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-900" key={entry.teacher.id}>
                {entry.teacher.fullName} — {absenceLabel(entry)}
              </span>
            ))}
          </div>
        ) : null}
        {rows.length === 0 ? (
          <EmptyState description="No teacher with a class is away. Choose “All classes” to cover any class by hand." title="Nothing to cover" />
        ) : (
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-3">Period</th>
                  <th className="px-3 py-3">Class</th>
                  <th className="px-3 py-3">Subject</th>
                  <th className="px-3 py-3">Teacher</th>
                  <th className="px-3 py-3">Substitute</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((slot) => (
                  <tr className={`align-top ${slot.needsCover ? "bg-amber-50/60" : ""}`} key={slot.routineId}>
                    <td className="whitespace-nowrap px-3 py-2">
                      {slot.period.name}
                      <span className="block text-xs text-muted-foreground">
                        {slot.period.startTime}–{slot.period.endTime}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {slot.class.name} ({slot.section.name})
                      {slot.room ? <span className="block text-xs text-muted-foreground">Room {slot.room}</span> : null}
                    </td>
                    <td className="px-3 py-2">{slot.subject.name}</td>
                    <td className="px-3 py-2">
                      {slot.teacher ? slot.teacher.fullName : <span className="text-muted-foreground">No teacher set</span>}
                      {slot.teacherAbsence ? (
                        <span className="block text-xs text-amber-900">{absenceLabel(slot.teacherAbsence)}</span>
                      ) : null}
                    </td>
                    <td className="min-w-64 px-3 py-2">
                      {slot.substitute ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{slot.substitute.teacher?.fullName ?? "—"}</span>
                          {editable ? (
                            <ConfirmActionButton
                              confirmLabel="Yes, remove"
                              confirmMessage="Remove this substitute?"
                              disabled={removeMutation.isPending}
                              onConfirm={() => removeMutation.mutate(slot.substitute?.id ?? "")}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Remove
                            </ConfirmActionButton>
                          ) : null}
                        </div>
                      ) : picking === slot.routineId && branchId ? (
                        <SubstitutePicker
                          accessToken={accessToken}
                          branchId={branchId}
                          date={day.date}
                          onCancel={() => setPicking(null)}
                          onDone={done}
                          requireCsrf={requireCsrf}
                          slot={slot}
                        />
                      ) : editable ? (
                        <Button
                          onClick={() => setPicking(slot.routineId)}
                          size="sm"
                          type="button"
                          variant={slot.needsCover ? "default" : "outline"}
                        >
                          Assign substitute
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">{slot.needsCover ? "Not covered" : "—"}</span>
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

  return (
    <section className="space-y-6">
      <PageHeader
        description="Cover the classes of teachers who are on leave or absent. Teachers on approved leave or marked Absent/Leave in staff attendance are listed automatically."
        title="Substitutes"
      />
      <div className="grid gap-4 md:grid-cols-3">
        {assignedBranches.length > 1 ? (
          <Field id="substitute-branch" label="Branch">
            <select
              className={selectClassName}
              id="substitute-branch"
              onChange={(event) => {
                setSelectedBranchId(event.target.value);
                setPicking(null);
              }}
              value={branchId ?? ""}
            >
              {assignedBranches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Field id="substitute-date" label="Date">
          <Input
            id="substitute-date"
            onChange={(event) => {
              setDate(event.target.value);
              setPicking(null);
              setMessage(null);
            }}
            type="date"
            value={date}
          />
        </Field>
        <Field id="substitute-show" label="Show">
          <select
            className={selectClassName}
            id="substitute-show"
            onChange={(event) => setShow(event.target.value as "cover" | "all")}
            value={show}
          >
            <option value="cover">Classes needing cover</option>
            <option value="all">All classes</option>
          </select>
        </Field>
      </div>

      {message ? (
        <p className="border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
          {message}
        </p>
      ) : null}
      {actionError ? <ErrorState description={actionError} title="Action not completed" /> : null}

      {renderDay()}
    </section>
  );
};

export { SubstituteManagement };

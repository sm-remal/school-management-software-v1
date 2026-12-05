"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  ConfirmActionButton,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClassSubjects } from "@/features/class-subjects/client/class-subject-api";
import { listClasses } from "@/features/classes/client/class-api";
import { listPeriods } from "@/features/periods/client/period-api";
import type { Period } from "@/features/periods/types/period.types";
import { listSections } from "@/features/sections/client/section-api";
import {
  listAssignableTeachers,
  listTeacherAssignments,
} from "@/features/teacher-assignments/client/teacher-assignment-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import type { ClassRoutine, DayOfWeek } from "../types/class-routine.types";
import {
  getWorkingDays,
  createClassRoutine,
  deleteClassRoutine,
  listSectionRoutine,
  listTeacherRoutine,
  updateClassRoutine,
} from "./class-routine-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const dayLabels: Readonly<Record<DayOfWeek, string>> = {
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The routine change could not be completed. Please try again.";

type SelectFieldProps = Readonly<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}>;

const SelectField = ({ id, label, value, onChange, children }: SelectFieldProps) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    <select
      className={selectClassName}
      id={id}
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  </label>
);

type Slot = Readonly<{ day: DayOfWeek; period: Period; routine: ClassRoutine | null }>;
type Draft = Readonly<{ subjectId: string; teacherId: string; room: string }>;

type RoutineGridProps = Readonly<{
  // Working days from the server; the weekly holiday (Friday) is left out.
  days: readonly DayOfWeek[];
  periods: readonly Period[];
  routines: readonly ClassRoutine[];
  view: "section" | "teacher";
  selected: Slot | null;
  onSelect?: ((slot: Slot) => void) | undefined;
}>;

const RoutineGrid = ({ days, periods, routines, view, selected, onSelect }: RoutineGridProps) => {
  const byKey = new Map(routines.map((item) => [`${item.dayOfWeek}:${item.periodId}`, item]));

  return (
    <div className="overflow-x-auto border border-border bg-card">
      <table className="min-w-full border-collapse text-left text-sm">
        <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="sticky left-0 bg-muted px-3 py-3">Day</th>
            {periods.map((period) => (
              <th className="min-w-36 border-l border-border px-3 py-3" key={period.id}>
                <span className="block normal-case text-foreground">{period.name}</span>
                <span className="block font-normal normal-case">
                  {period.startTime} – {period.endTime}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {days.map((day) => (
            <tr key={day}>
              <th className="sticky left-0 bg-card px-3 py-3 font-medium" scope="row">
                {dayLabels[day]}
              </th>
              {periods.map((period) => {
                if (period.isBreak) {
                  return (
                    <td
                      className="border-l border-border bg-amber-50 px-3 py-3 text-center text-xs text-amber-800"
                      key={period.id}
                    >
                      Break
                    </td>
                  );
                }
                const routine = byKey.get(`${day}:${period.id}`) ?? null;
                const isSelected = selected?.day === day && selected.period.id === period.id;
                const content = routine ? (
                  <>
                    <span className="block font-medium">{routine.subject.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {view === "section"
                        ? (routine.teacher?.fullName ?? "No teacher")
                        : `${routine.section.class.name} · ${routine.section.name}`}
                      {routine.teacher && routine.teacher.status !== "ACTIVE" ? " · inactive" : ""}
                    </span>
                    {routine.room ? (
                      <span className="block text-xs text-muted-foreground">Room {routine.room}</span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">{onSelect ? "+ Add" : "—"}</span>
                );

                return (
                  <td
                    className={`border-l border-border p-0 align-top ${isSelected ? "bg-blue-50" : ""}`}
                    key={period.id}
                  >
                    {onSelect ? (
                      <button
                        aria-label={`${dayLabels[day]}, ${period.name}${routine ? `: ${routine.subject.name}` : ": empty"}`}
                        className="block h-full min-h-16 w-full px-3 py-2 text-left hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
                        onClick={() => onSelect({ day, period, routine })}
                        type="button"
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="min-h-16 px-3 py-2">{content}</div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ClassRoutineManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();

  const [view, setView] = useState<"section" | "teacher">("section");
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [draft, setDraft] = useState<Draft>({ subjectId: "", teacherId: "", room: "" });
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("academic-setup.create");
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const ready = branchId !== null && accessToken !== null;

  const academicYearsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });
  const classesQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.classes.list(branchId ?? ""),
    queryFn: () => listClasses(branchId ?? "", accessToken ?? ""),
  });
  const workingDaysQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.classRoutines.workingDays(),
    queryFn: () => getWorkingDays(accessToken ?? ""),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const workingDays = workingDaysQuery.data?.data ?? [];
  const periodsQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.periods.list(branchId ?? ""),
    queryFn: () => listPeriods(branchId ?? "", accessToken ?? ""),
  });
  const teachersQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.teacherAssignments.teachers(branchId ?? ""),
    queryFn: () => listAssignableTeachers(branchId ?? "", accessToken ?? ""),
  });

  const academicYears = (academicYearsQuery.data?.data ?? []).filter(
    (year) => year.status === "ACTIVE",
  );
  const classes = (classesQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const periods = periodsQuery.data?.data ?? [];
  const teachers = teachersQuery.data?.data ?? [];
  const academicYearId =
    selectedAcademicYearId ??
    academicYears.find((year) => year.isCurrent)?.id ??
    academicYears[0]?.id ??
    null;
  const classId = selectedClassId ?? classes[0]?.id ?? null;
  const teacherId = selectedTeacherId ?? teachers[0]?.id ?? null;
  const contextReady = ready && academicYearId !== null && classId !== null;

  const sectionsQuery = useQuery({
    enabled: contextReady && view === "section",
    queryKey: queryKeys.sections.list(branchId ?? "", academicYearId ?? "", classId ?? ""),
    queryFn: () =>
      listSections(branchId ?? "", academicYearId ?? "", classId ?? "", accessToken ?? ""),
  });
  const classSubjectsQuery = useQuery({
    enabled: contextReady && view === "section",
    queryKey: queryKeys.classSubjects.list(branchId ?? "", academicYearId ?? "", classId ?? ""),
    queryFn: () =>
      listClassSubjects(branchId ?? "", academicYearId ?? "", classId ?? "", accessToken ?? ""),
  });

  const sections = (sectionsQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const sectionId =
    selectedSectionId && sections.some((item) => item.id === selectedSectionId)
      ? selectedSectionId
      : (sections[0]?.id ?? null);

  const sectionRoutineQuery = useQuery({
    enabled: ready && view === "section" && sectionId !== null,
    queryKey: queryKeys.classRoutines.section(branchId ?? "", sectionId ?? ""),
    queryFn: () => listSectionRoutine(branchId ?? "", sectionId ?? "", accessToken ?? ""),
  });
  const assignmentsQuery = useQuery({
    enabled: ready && view === "section" && sectionId !== null,
    queryKey: queryKeys.teacherAssignments.list(branchId ?? "", sectionId ?? ""),
    queryFn: () => listTeacherAssignments(branchId ?? "", sectionId ?? "", accessToken ?? ""),
  });
  const teacherRoutineQuery = useQuery({
    enabled: ready && view === "teacher" && teacherId !== null && academicYearId !== null,
    queryKey: queryKeys.classRoutines.teacher(branchId ?? "", teacherId ?? "", academicYearId ?? ""),
    queryFn: () =>
      listTeacherRoutine(branchId ?? "", teacherId ?? "", academicYearId ?? "", accessToken ?? ""),
  });

  const closeEditor = (): void => {
    setSlot(null);
    setDraft({ subjectId: "", teacherId: "", room: "" });
  };

  const requireSession = () => {
    if (!branchId || !accessToken || !csrfToken) {
      throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    }
    return { branchId, accessToken, csrfToken };
  };

  const onChanged = async (): Promise<void> => {
    if (branchId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.classRoutines.all(branchId) });
    }
    setActionError(null);
    closeEditor();
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const session = requireSession();
      if (!slot || !sectionId) {
        throw new ApiError("Select a routine slot first.", { status: 400, code: "NO_SLOT" });
      }
      const fields = {
        subjectId: draft.subjectId,
        teacherEmployeeId: draft.teacherId || null,
        room: draft.room.trim() || null,
      };
      return slot.routine
        ? updateClassRoutine(
            session.branchId,
            slot.routine.id,
            fields,
            session.accessToken,
            session.csrfToken,
          )
        : createClassRoutine(
            session.branchId,
            { ...fields, sectionId, dayOfWeek: slot.day, periodId: slot.period.id },
            session.accessToken,
            session.csrfToken,
          );
    },
    onSuccess: onChanged,
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (routine: ClassRoutine) => {
      const session = requireSession();
      return deleteClassRoutine(session.branchId, routine.id, session.accessToken, session.csrfToken);
    },
    onSuccess: onChanged,
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const selectSlot = (next: Slot): void => {
    if (next.routine ? !canUpdate : !canCreate) {
      return;
    }
    setActionError(null);
    setSlot(next);
    setDraft({
      subjectId: next.routine?.subjectId ?? "",
      teacherId: next.routine?.teacherEmployeeId ?? "",
      room: next.routine?.room ?? "",
    });
  };

  const resetSelection = (level: "branch" | "year" | "class" | "section" | "teacher"): void => {
    if (level === "branch") {
      setSelectedAcademicYearId(null);
      setSelectedClassId(null);
      setSelectedTeacherId(null);
    }
    if (level !== "section" && level !== "teacher") {
      setSelectedSectionId(null);
    }
    setActionError(null);
    closeEditor();
  };

  if (!accessToken) {
    return (
      <ErrorState
        description="Refresh the page and sign in again if needed."
        title="Session is not ready"
      />
    );
  }

  if (assignedBranches.length === 0) {
    return (
      <EmptyState description="No active branch is assigned to this account." title="No branch access" />
    );
  }

  const classSubjects = classSubjectsQuery.data?.data ?? [];
  const assignments = assignmentsQuery.data?.data ?? [];
  const assignedTeacherIds = new Set(
    assignments.filter((item) => item.subjectId === draft.subjectId).map((item) => item.employeeId),
  );
  const assignedTeachers = teachers.filter((teacher) => assignedTeacherIds.has(teacher.id));
  const otherTeachers = teachers.filter((teacher) => !assignedTeacherIds.has(teacher.id));
  const currentTeacher = slot?.routine?.teacher ?? null;
  const currentTeacherMissing =
    currentTeacher !== null && !teachers.some((teacher) => teacher.id === currentTeacher.id);
  const currentSubjectMissing =
    slot?.routine !== null &&
    slot?.routine !== undefined &&
    !classSubjects.some((item) => item.subjectId === slot.routine?.subjectId);

  const renderEditor = (): ReactNode => {
    if (!slot) {
      return null;
    }
    return (
      <form
        className="space-y-4 border border-border bg-card p-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate();
        }}
      >
        <h2 className="font-heading text-lg font-semibold">
          {dayLabels[slot.day]} · {slot.period.name} ({slot.period.startTime} – {slot.period.endTime})
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <SelectField
            id="routine-subject"
            label="Subject"
            onChange={(value) => setDraft((current) => ({ ...current, subjectId: value }))}
            value={draft.subjectId}
          >
            <option value="">Select a subject</option>
            {currentSubjectMissing && slot.routine ? (
              <option value={slot.routine.subjectId}>{slot.routine.subject.name}</option>
            ) : null}
            {classSubjects.map((item) => (
              <option key={item.subjectId} value={item.subjectId}>
                {item.subject.name} ({item.subject.code})
              </option>
            ))}
          </SelectField>
          <SelectField
            id="routine-teacher"
            label="Teacher"
            onChange={(value) => setDraft((current) => ({ ...current, teacherId: value }))}
            value={draft.teacherId}
          >
            <option value="">No teacher yet</option>
            {currentTeacherMissing && currentTeacher ? (
              <option value={currentTeacher.id}>
                {currentTeacher.fullName} ({currentTeacher.employeeNo}) · inactive
              </option>
            ) : null}
            {assignedTeachers.length > 0 ? (
              <optgroup label="Assigned to this subject">
                {assignedTeachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {teacher.fullName} ({teacher.employeeNo})
                  </option>
                ))}
              </optgroup>
            ) : null}
            <optgroup label={assignedTeachers.length > 0 ? "Other teachers" : "Teachers"}>
              {otherTeachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.fullName} ({teacher.employeeNo})
                </option>
              ))}
            </optgroup>
          </SelectField>
          <label className="block space-y-2 text-sm font-medium" htmlFor="routine-room">
            <span className="block">Room (optional)</span>
            <Input
              id="routine-room"
              maxLength={60}
              onChange={(event) => setDraft((current) => ({ ...current, room: event.target.value }))}
              value={draft.room}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={saveMutation.isPending || draft.subjectId === ""} type="submit">
            {saveMutation.isPending ? "Saving…" : slot.routine ? "Save changes" : "Add to routine"}
          </Button>
          <Button
            disabled={saveMutation.isPending}
            onClick={closeEditor}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          {slot.routine && canUpdate ? (
            <ConfirmActionButton
              disabled={deleteMutation.isPending}
              onConfirm={() => {
                if (slot.routine) {
                  deleteMutation.mutate(slot.routine);
                }
              }}
              type="button"
              variant="destructive"
            >
              Remove from routine
            </ConfirmActionButton>
          ) : null}
        </div>
      </form>
    );
  };

  const renderBody = (): ReactNode => {
    if (
      academicYearsQuery.isPending ||
      classesQuery.isPending ||
      periodsQuery.isPending ||
      workingDaysQuery.isPending
    ) {
      return <LoadingState label="Loading academic setup" />;
    }
    if (academicYearsQuery.isError || classesQuery.isError || periodsQuery.isError) {
      return (
        <ErrorState
          description={getErrorMessage(
            academicYearsQuery.error ?? classesQuery.error ?? periodsQuery.error,
          )}
          title="Academic setup could not be loaded"
        />
      );
    }
    if (academicYears.length === 0 || classes.length === 0) {
      return (
        <EmptyState
          description="Create an active academic year and class for this branch first."
          title="Academic setup is incomplete"
        />
      );
    }
    if (periods.length === 0) {
      return (
        <EmptyState
          description="Create the daily periods on the Periods page before building the routine."
          title="No periods found"
        />
      );
    }

    if (view === "teacher") {
      if (teachersQuery.isPending) {
        return <LoadingState label="Loading teachers" />;
      }
      if (teachers.length === 0) {
        return (
          <EmptyState
            description="Add active employees of type Teacher to see their routine."
            title="No teachers found"
          />
        );
      }
      if (teacherRoutineQuery.isPending) {
        return <LoadingState label="Loading teacher routine" />;
      }
      if (teacherRoutineQuery.isError) {
        return (
          <ErrorState
            description={getErrorMessage(teacherRoutineQuery.error)}
            title="Teacher routine could not be loaded"
          />
        );
      }
      return (
        <RoutineGrid
          days={workingDays}
          periods={periods}
          routines={teacherRoutineQuery.data.data}
          selected={null}
          view="teacher"
        />
      );
    }

    if (sectionsQuery.isPending || classSubjectsQuery.isPending) {
      return <LoadingState label="Loading sections and subjects" />;
    }
    if (sectionsQuery.isError || classSubjectsQuery.isError) {
      return (
        <ErrorState
          description={getErrorMessage(sectionsQuery.error ?? classSubjectsQuery.error)}
          title="Sections or subjects could not be loaded"
        />
      );
    }
    if (sections.length === 0) {
      return (
        <EmptyState
          description="Create an active section for this class and academic year first."
          title="No sections found"
        />
      );
    }
    if (classSubjects.length === 0) {
      return (
        <EmptyState
          description="Assign subjects to this class on the Class subject assignments page first."
          title="No subjects assigned to this class"
        />
      );
    }
    if (sectionRoutineQuery.isPending) {
      return <LoadingState label="Loading class routine" />;
    }
    if (sectionRoutineQuery.isError) {
      return (
        <ErrorState
          description={getErrorMessage(sectionRoutineQuery.error)}
          title="Class routine could not be loaded"
        />
      );
    }
    return (
      <div className="space-y-4">
        {canCreate || canUpdate ? (
          <p className="text-sm text-muted-foreground">
            Click a cell to add or change a class. A teacher cannot be in two classes in the same
            period.
          </p>
        ) : null}
        <RoutineGrid
          days={workingDays}
          onSelect={canCreate || canUpdate ? selectSlot : undefined}
          periods={periods}
          routines={sectionRoutineQuery.data.data}
          selected={slot}
          view="section"
        />
        {renderEditor()}
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Build the weekly class routine for each section and view each teacher's schedule."
        title="Class routine"
      />

      <div className="flex gap-2" role="tablist">
        {(["section", "teacher"] as const).map((option) => (
          <Button
            aria-selected={view === option}
            key={option}
            onClick={() => {
              setView(option);
              resetSelection("section");
            }}
            role="tab"
            type="button"
            variant={view === option ? "default" : "outline"}
          >
            {option === "section" ? "By section" : "By teacher"}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <SelectField
          id="routine-branch"
          label="Branch"
          onChange={(value) => {
            setSelectedBranchId(value);
            resetSelection("branch");
          }}
          value={branchId ?? ""}
        >
          {assignedBranches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="routine-year"
          label="Academic year"
          onChange={(value) => {
            setSelectedAcademicYearId(value);
            resetSelection("year");
          }}
          value={academicYearId ?? ""}
        >
          {academicYears.map((year) => (
            <option key={year.id} value={year.id}>
              {year.name}
              {year.isCurrent ? " (Current)" : ""}
            </option>
          ))}
        </SelectField>
        {view === "section" ? (
          <>
            <SelectField
              id="routine-class"
              label="Class"
              onChange={(value) => {
                setSelectedClassId(value);
                resetSelection("class");
              }}
              value={classId ?? ""}
            >
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              id="routine-section"
              label="Section"
              onChange={(value) => {
                setSelectedSectionId(value);
                resetSelection("section");
              }}
              value={sectionId ?? ""}
            >
              {sections.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          </>
        ) : (
          <SelectField
            id="routine-teacher-filter"
            label="Teacher"
            onChange={(value) => {
              setSelectedTeacherId(value);
              resetSelection("teacher");
            }}
            value={teacherId ?? ""}
          >
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>
                {teacher.fullName} ({teacher.employeeNo})
              </option>
            ))}
          </SelectField>
        )}
      </div>

      {actionError ? <ErrorState description={actionError} title="Routine change failed" /> : null}

      {renderBody()}
    </section>
  );
};

export { ClassRoutineManagement };

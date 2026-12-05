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
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClassSubjects } from "@/features/class-subjects/client/class-subject-api";
import { listClasses } from "@/features/classes/client/class-api";
import { listSections } from "@/features/sections/client/section-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import type { TeacherAssignment } from "../types/teacher-assignment.types";
import {
  createTeacherAssignment,
  listAssignableTeachers,
  listTeacherAssignments,
  removeTeacherAssignment,
} from "./teacher-assignment-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const roleLabels: Readonly<Record<string, string>> = {
  COMPULSORY: "Compulsory",
  OPTIONAL: "Optional",
  FOURTH: "4th subject",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The teacher assignment change could not be completed. Please try again.";

type SelectFieldProps = Readonly<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}>;

const SelectField = ({ id, label, value, onChange, disabled, children }: SelectFieldProps) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    <select
      className={selectClassName}
      disabled={disabled}
      id={id}
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      {children}
    </select>
  </label>
);

const TeacherAssignmentManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();

  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [pendingTeacher, setPendingTeacher] = useState<Readonly<Record<string, string>>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canAssign = permissionCodes.includes("academic-setup.create");
  const canRemove = permissionCodes.includes("academic-setup.update");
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
  const teachersQuery = useQuery({
    enabled: ready,
    queryKey: queryKeys.teacherAssignments.teachers(branchId ?? ""),
    queryFn: () => listAssignableTeachers(branchId ?? "", accessToken ?? ""),
  });

  const academicYears = (academicYearsQuery.data?.data ?? []).filter(
    (year) => year.status === "ACTIVE",
  );
  const classes = (classesQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const academicYearId =
    selectedAcademicYearId ??
    academicYears.find((year) => year.isCurrent)?.id ??
    academicYears[0]?.id ??
    null;
  const classId = selectedClassId ?? classes[0]?.id ?? null;
  const contextReady = ready && academicYearId !== null && classId !== null;

  const sectionsQuery = useQuery({
    enabled: contextReady,
    queryKey: queryKeys.sections.list(branchId ?? "", academicYearId ?? "", classId ?? ""),
    queryFn: () =>
      listSections(branchId ?? "", academicYearId ?? "", classId ?? "", accessToken ?? ""),
  });
  const classSubjectsQuery = useQuery({
    enabled: contextReady,
    queryKey: queryKeys.classSubjects.list(branchId ?? "", academicYearId ?? "", classId ?? ""),
    queryFn: () =>
      listClassSubjects(branchId ?? "", academicYearId ?? "", classId ?? "", accessToken ?? ""),
  });

  const sections = (sectionsQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const sectionId =
    selectedSectionId && sections.some((item) => item.id === selectedSectionId)
      ? selectedSectionId
      : (sections[0]?.id ?? null);

  const assignmentsQuery = useQuery({
    enabled: ready && sectionId !== null,
    queryKey: queryKeys.teacherAssignments.list(branchId ?? "", sectionId ?? ""),
    queryFn: () => listTeacherAssignments(branchId ?? "", sectionId ?? "", accessToken ?? ""),
  });

  const refreshAssignments = async (): Promise<void> => {
    if (branchId && sectionId) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.teacherAssignments.list(branchId, sectionId),
      });
    }
  };

  const assignMutation = useMutation({
    mutationFn: async ({ subjectId, employeeId }: { subjectId: string; employeeId: string }) => {
      if (!branchId || !sectionId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or section selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }
      return createTeacherAssignment(
        branchId,
        { sectionId, subjectId, employeeId },
        accessToken,
        csrfToken,
      );
    },
    onSuccess: async (_data, variables) => {
      await refreshAssignments();
      setPendingTeacher((current) => ({ ...current, [variables.subjectId]: "" }));
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const removeMutation = useMutation({
    mutationFn: async (assignment: TeacherAssignment) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }
      return removeTeacherAssignment(branchId, assignment.id, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshAssignments();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  // Changing the branch resets year and class; changing year or class only
  // resets the section, because sections belong to one class and year.
  const resetBelow = (level: "branch" | "year" | "class"): void => {
    if (level === "branch") {
      setSelectedAcademicYearId(null);
      setSelectedClassId(null);
    }
    setSelectedSectionId(null);
    setPendingTeacher({});
    setActionError(null);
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

  const teachers = teachersQuery.data?.data ?? [];
  const assignments = assignmentsQuery.data?.data ?? [];
  const classSubjects = classSubjectsQuery.data?.data ?? [];

  const renderBody = (): ReactNode => {
    if (academicYearsQuery.isPending || classesQuery.isPending) {
      return <LoadingState label="Loading academic setup" />;
    }
    if (academicYearsQuery.isError || classesQuery.isError) {
      return (
        <ErrorState
          description={getErrorMessage(academicYearsQuery.error ?? classesQuery.error)}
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
    if (assignmentsQuery.isPending) {
      return <LoadingState label="Loading teacher assignments" />;
    }
    if (assignmentsQuery.isError) {
      return (
        <ErrorState
          description={getErrorMessage(assignmentsQuery.error)}
          title="Teacher assignments could not be loaded"
        />
      );
    }

    return (
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Subject</th>
              <th className="px-4 py-3">Assigned teachers</th>
              {canAssign ? <th className="px-4 py-3">Assign a teacher</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {classSubjects.map((classSubject) => {
              const subjectAssignments = assignments.filter(
                (assignment) => assignment.subjectId === classSubject.subjectId,
              );
              const assignedIds = new Set(subjectAssignments.map((item) => item.employeeId));
              const available = teachers.filter((teacher) => !assignedIds.has(teacher.id));
              const selected = pendingTeacher[classSubject.subjectId] ?? "";

              return (
                <tr key={classSubject.id}>
                  <td className="px-4 py-4 align-top">
                    <p className="font-medium">{classSubject.subject.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {classSubject.subject.code} · {roleLabels[classSubject.role] ?? classSubject.role}
                    </p>
                  </td>
                  <td className="px-4 py-4 align-top">
                    {subjectAssignments.length === 0 ? (
                      <span className="text-muted-foreground">Not assigned</span>
                    ) : (
                      <ul className="space-y-2">
                        {subjectAssignments.map((assignment) => (
                          <li className="flex flex-wrap items-center gap-2" key={assignment.id}>
                            <span>
                              {assignment.employee.fullName}{" "}
                              <span className="text-xs text-muted-foreground">
                                ({assignment.employee.employeeNo})
                                {assignment.employee.status === "ACTIVE" ? "" : " · inactive"}
                              </span>
                            </span>
                            {canRemove ? (
                              <ConfirmActionButton
                                confirmLabel="Yes, remove"
                                confirmMessage="Remove this teacher from the subject?"
                                disabled={removeMutation.isPending}
                                onConfirm={() => removeMutation.mutate(assignment)}
                                size="sm"
                                type="button"
                                variant="destructive"
                              >
                                Remove
                              </ConfirmActionButton>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  {canAssign ? (
                    <td className="px-4 py-4 align-top">
                      <div className="flex min-w-72 gap-2">
                        <select
                          aria-label={`Teacher for ${classSubject.subject.name}`}
                          className={selectClassName}
                          disabled={available.length === 0}
                          onChange={(event) =>
                            setPendingTeacher((current) => ({
                              ...current,
                              [classSubject.subjectId]: event.target.value,
                            }))
                          }
                          value={selected}
                        >
                          <option value="">
                            {available.length === 0 ? "No more teachers" : "Select a teacher"}
                          </option>
                          {available.map((teacher) => (
                            <option key={teacher.id} value={teacher.id}>
                              {teacher.fullName} ({teacher.employeeNo})
                            </option>
                          ))}
                        </select>
                        <Button
                          className="h-10 bg-green-600 text-white hover:bg-green-700"
                          disabled={!selected || assignMutation.isPending}
                          onClick={() =>
                            assignMutation.mutate({
                              subjectId: classSubject.subjectId,
                              employeeId: selected,
                            })
                          }
                          type="button"
                        >
                          Assign
                        </Button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        description="Choose which teacher teaches each subject in a section for the academic year."
        title="Teacher assignments"
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          id="assignment-branch"
          label="Branch"
          onChange={(value) => {
            setSelectedBranchId(value);
            resetBelow("branch");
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
          disabled={academicYears.length === 0}
          id="assignment-year"
          label="Academic year"
          onChange={(value) => {
            setSelectedAcademicYearId(value);
            resetBelow("year");
          }}
          value={academicYearId ?? ""}
        >
          {academicYears.map((year) => (
            <option key={year.id} value={year.id}>
              {year.name}
              {year.isCurrent ? " (current)" : ""}
            </option>
          ))}
        </SelectField>
        <SelectField
          disabled={classes.length === 0}
          id="assignment-class"
          label="Class"
          onChange={(value) => {
            setSelectedClassId(value);
            resetBelow("class");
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
          disabled={sections.length === 0}
          id="assignment-section"
          label="Section"
          onChange={(value) => {
            setSelectedSectionId(value);
            setPendingTeacher({});
            setActionError(null);
          }}
          value={sectionId ?? ""}
        >
          {sections.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>
      </div>

      {canAssign && !teachersQuery.isPending && teachers.length === 0 ? (
        <EmptyState
          description="Add active employees with the type Teacher on the Employees page to assign them here."
          title="No active teachers in this branch"
        />
      ) : null}

      {actionError ? <ErrorState description={actionError} title="Teacher assignment failed" /> : null}

      {renderBody()}
    </section>
  );
};

export { TeacherAssignmentManagement };

"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  PageHeader,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import { listSubjects } from "@/features/subjects/client/subject-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  createClassSubject,
  listClassSubjects,
  updateClassSubject,
} from "./class-subject-api";
import type { ClassSubject } from "../types/class-subject.types";

const roles = ["COMPULSORY", "OPTIONAL", "FOURTH"] as const;

const classSubjectFormSchema = z.object({
  subjectId: z.uuid("Select a subject"),
  role: z.enum(roles),
});

type ClassSubjectFormValues = z.input<typeof classSubjectFormSchema>;

const emptyFormValues: ClassSubjectFormValues = {
  subjectId: "",
  role: "COMPULSORY",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The class subject assignment could not be completed. Please try again.";

const roleLabel = (role: (typeof roles)[number]): string =>
  role === "COMPULSORY"
    ? "Compulsory"
    : role === "OPTIONAL"
      ? "Optional"
      : "Fourth subject";

const ClassSubjectManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string | null>(
    null,
  );
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [editingAssignment, setEditingAssignment] = useState<ClassSubject | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("academic-setup.create");
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const form = useForm<ClassSubjectFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(classSubjectFormSchema),
  });

  const academicYearsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.academicYears.list(branchId ?? ""),
    queryFn: () => listAcademicYears(branchId ?? "", accessToken ?? ""),
  });
  const classesQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.classes.list(branchId ?? ""),
    queryFn: () => listClasses(branchId ?? "", accessToken ?? ""),
  });
  const subjectsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.subjects.list(branchId ?? ""),
    queryFn: () => listSubjects(branchId ?? "", accessToken ?? ""),
  });

  const academicYears = academicYearsQuery.data?.data ?? [];
  const classes = classesQuery.data?.data ?? [];
  const subjects = subjectsQuery.data?.data ?? [];
  const academicYearId =
    selectedAcademicYearId ??
    academicYears.find((year) => year.isCurrent)?.id ??
    academicYears[0]?.id ??
    null;
  const classId = selectedClassId ?? classes[0]?.id ?? null;

  const assignmentsQuery = useQuery({
    enabled:
      branchId !== null &&
      academicYearId !== null &&
      classId !== null &&
      accessToken !== null,
    queryKey: queryKeys.classSubjects.list(
      branchId ?? "",
      academicYearId ?? "",
      classId ?? "",
    ),
    queryFn: () =>
      listClassSubjects(
        branchId ?? "",
        academicYearId ?? "",
        classId ?? "",
        accessToken ?? "",
      ),
  });

  const refresh = async (): Promise<void> => {
    if (branchId && academicYearId && classId) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.classSubjects.list(branchId, academicYearId, classId),
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (values: ClassSubjectFormValues) => {
      if (!branchId || !academicYearId || !classId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or academic selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const data = classSubjectFormSchema.parse(values);
      return editingAssignment
        ? updateClassSubject(
            branchId,
            editingAssignment.id,
            { role: data.role },
            accessToken,
            csrfToken,
          )
        : createClassSubject(
            branchId,
            { ...data, academicYearId, classId },
            accessToken,
            csrfToken,
          );
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
      setEditingAssignment(null);
      setIsFormOpen(false);
      form.reset(emptyFormValues);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const openCreate = (): void => {
    setActionError(null);
    setEditingAssignment(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEdit = (assignment: ClassSubject): void => {
    setActionError(null);
    setEditingAssignment(assignment);
    form.reset({ subjectId: assignment.subjectId, role: assignment.role });
    setIsFormOpen(true);
  };

  const selectBranch = (nextBranchId: string): void => {
    setSelectedBranchId(nextBranchId);
    setSelectedAcademicYearId(null);
    setSelectedClassId(null);
    setEditingAssignment(null);
    setIsFormOpen(false);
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
      <EmptyState
        description="No active branch is assigned to this account."
        title="No branch access"
      />
    );
  }

  if (academicYearsQuery.isPending || classesQuery.isPending || subjectsQuery.isPending) {
    return <LoadingState label="Loading academic setup" />;
  }

  if (academicYearsQuery.isError || classesQuery.isError || subjectsQuery.isError) {
    return (
      <ErrorState
        description={getErrorMessage(
          academicYearsQuery.error ?? classesQuery.error ?? subjectsQuery.error,
        )}
        title="Academic setup could not be loaded"
      />
    );
  }

  if (academicYears.length === 0 || classes.length === 0 || subjects.length === 0) {
    return (
      <EmptyState
        description="Create at least one academic year, class, and subject for this branch before assigning subjects."
        title="Academic setup is incomplete"
      />
    );
  }

  if (assignmentsQuery.isPending) {
    return <LoadingState label="Loading class subject assignments" />;
  }

  if (assignmentsQuery.isError) {
    return (
      <ErrorState
        description={getErrorMessage(assignmentsQuery.error)}
        title="Class subject assignments could not be loaded"
      />
    );
  }

  const assignments = assignmentsQuery.data.data;
  const assignedSubjectIds = new Set(assignments.map((assignment) => assignment.subjectId));
  const availableSubjects = subjects.filter(
    (subject) => !assignedSubjectIds.has(subject.id),
  );

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" disabled={availableSubjects.length === 0} onClick={openCreate} type="button">
              Assign subject
            </Button>
          ) : undefined
        }
        description="Assign existing branch subjects to a class for an academic year. Marks and grading rules are configured separately after approval."
        title="Class subject assignments"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <label className="space-y-2 text-sm font-medium" htmlFor="class-subject-branch">
          Branch
          <select
            className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            id="class-subject-branch"
            onChange={(event) => selectBranch(event.target.value)}
            value={branchId ?? ""}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-2 text-sm font-medium" htmlFor="class-subject-year">
          Academic year
          <select
            className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            id="class-subject-year"
            onChange={(event) => setSelectedAcademicYearId(event.target.value)}
            value={academicYearId ?? ""}
          >
            {academicYears.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}{year.isCurrent ? " (Current)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-2 text-sm font-medium" htmlFor="class-subject-class">
          Class
          <select
            className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            id="class-subject-class"
            onChange={(event) => setSelectedClassId(event.target.value)}
            value={classId ?? ""}
          >
            {classes.map((schoolClass) => (
              <option key={schoolClass.id} value={schoolClass.id}>
                {schoolClass.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {actionError ? (
        <ErrorState description={actionError} title="Class subject change failed" />
      ) : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingAssignment ? "Update subject role" : "Assign subject"}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm font-medium" htmlFor="class-subject-subject">
              Subject
              <select
                className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none disabled:cursor-not-allowed disabled:opacity-70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                disabled={editingAssignment !== null}
                id="class-subject-subject"
                {...form.register("subjectId")}
              >
                <option value="">Select a subject</option>
                {(editingAssignment ? [editingAssignment.subject] : availableSubjects).map(
                  (subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name} ({subject.code})
                    </option>
                  ),
                )}
              </select>
              <FormMessage
                id="class-subject-subject-error"
                message={form.formState.errors.subjectId?.message}
              />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="class-subject-role">
              Assignment role
              <select
                className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                id="class-subject-role"
                {...form.register("role")}
              >
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {roleLabel(role)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-sm text-muted-foreground">
            Role is stored for configuration only. Official optional/fourth-subject
            calculation rules are not implemented until approved.
          </p>
          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending
                ? "Saving…"
                : editingAssignment
                  ? "Save role"
                  : "Assign subject"}
            </Button>
            <Button
              disabled={saveMutation.isPending}
              onClick={() => {
                setEditingAssignment(null);
                setIsFormOpen(false);
                form.reset(emptyFormValues);
              }}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {assignments.length === 0 ? (
        <EmptyState
          description="Assign the first subject to this class and academic year."
          title="No subject assignments found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {assignments.map((assignment) => (
                <tr key={assignment.id}>
                  <td className="px-4 py-4 font-medium">
                    {assignment.subject.name}
                    {assignment.subject.isHifz ? (
                      <span className="ml-2 bg-amber-100 px-2 py-1 text-xs text-amber-800">
                        HIFZ
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-4 text-muted-foreground">
                    {assignment.subject.code}
                  </td>
                  <td className="px-4 py-4">{roleLabel(assignment.role)}</td>
                  <td className="px-4 py-4 text-right">
                    {canUpdate ? (
                      <Button
                        onClick={() => openEdit(assignment)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Change role
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export { ClassSubjectManagement, classSubjectFormSchema };
export type { ClassSubjectFormValues };

"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ConfirmActionButton,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  PageHeader,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listClasses } from "@/features/classes/client/class-api";
import type { SchoolClass } from "@/features/classes/types/class.types";
import { listAssignableTeachers } from "@/features/teacher-assignments/client/teacher-assignment-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  createSection,
  listSections,
  setClassTeacher,
  setSectionStatus,
  updateSection,
} from "./section-api";
import type { Section } from "../types/section.types";

const sectionFormSchema = z.object({
  name: z.string().trim().min(1, "Section name is required").max(120),
  code: z.string().trim().max(40),
  capacity: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === "" || (Number.isInteger(Number(value)) && Number(value) > 0),
      "Capacity must be a positive whole number",
    ),
});

type SectionFormValues = z.input<typeof sectionFormSchema>;

const emptyFormValues: SectionFormValues = {
  name: "",
  code: "",
  capacity: "",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The section change could not be completed. Please try again.";

const formatClassTeacher = (section: Section): string =>
  section.classTeacher
    ? `${section.classTeacher.fullName} (${section.classTeacher.employeeNo})${
        section.classTeacher.status === "ACTIVE" ? "" : " · inactive"
      }`
    : "";

const SectionManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState<string | null>(
    null,
  );
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("academic-setup.create");
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const canDeactivate = permissionCodes.includes("academic-setup.deactivate");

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

  const teachersQuery = useQuery({
    enabled: branchId !== null && accessToken !== null && canUpdate,
    queryKey: queryKeys.teacherAssignments.teachers(branchId ?? ""),
    queryFn: () => listAssignableTeachers(branchId ?? "", accessToken ?? ""),
  });
  const teachers = teachersQuery.data?.data ?? [];

  const academicYears = academicYearsQuery.data?.data ?? [];
  const classes = classesQuery.data?.data ?? [];
  const academicYearId =
    selectedAcademicYearId ??
    academicYears.find((year) => year.isCurrent)?.id ??
    academicYears[0]?.id ??
    null;
  const classId = selectedClassId ?? classes[0]?.id ?? null;

  const sectionsQuery = useQuery({
    enabled:
      branchId !== null &&
      academicYearId !== null &&
      classId !== null &&
      accessToken !== null,
    queryKey: queryKeys.sections.list(
      branchId ?? "",
      academicYearId ?? "",
      classId ?? "",
    ),
    queryFn: () =>
      listSections(
        branchId ?? "",
        academicYearId ?? "",
        classId ?? "",
        accessToken ?? "",
      ),
  });

  const form = useForm<SectionFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(sectionFormSchema),
  });

  const refresh = async (): Promise<void> => {
    if (branchId && academicYearId && classId) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.sections.list(branchId, academicYearId, classId),
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (values: SectionFormValues) => {
      if (!branchId || !academicYearId || !classId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or academic selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const data = sectionFormSchema.parse(values);
      const sharedInput = {
        name: data.name,
        code: data.code || null,
        capacity: data.capacity === "" ? null : Number(data.capacity),
      };

      return editingSection
        ? updateSection(
            branchId,
            editingSection.id,
            sharedInput,
            accessToken,
            csrfToken,
          )
        : createSection(
            branchId,
            { ...sharedInput, academicYearId, classId },
            accessToken,
            csrfToken,
          );
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
      setEditingSection(null);
      setIsFormOpen(false);
      form.reset(emptyFormValues);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      section,
      action,
    }: {
      section: Section;
      action: "activate" | "deactivate";
    }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return setSectionStatus(branchId, section.id, action, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const classTeacherMutation = useMutation({
    mutationFn: async ({
      section,
      employeeId,
    }: {
      section: Section;
      employeeId: string | null;
    }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return setClassTeacher(branchId, section.id, employeeId, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const openCreate = (): void => {
    setActionError(null);
    setEditingSection(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEdit = (section: Section): void => {
    setActionError(null);
    setEditingSection(section);
    form.reset({
      name: section.name,
      code: section.code ?? "",
      capacity: section.capacity?.toString() ?? "",
    });
    setIsFormOpen(true);
  };

  const selectBranch = (nextBranchId: string): void => {
    setSelectedBranchId(nextBranchId);
    setSelectedAcademicYearId(null);
    setSelectedClassId(null);
    setEditingSection(null);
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
        description="Create at least one academic year and one class for this branch before configuring sections."
        title="Academic setup is incomplete"
      />
    );
  }

  if (sectionsQuery.isPending) {
    return <LoadingState label="Loading sections" />;
  }

  if (sectionsQuery.isError) {
    return (
      <ErrorState
        description={getErrorMessage(sectionsQuery.error)}
        title="Sections could not be loaded"
      />
    );
  }

  const sections = sectionsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreate} type="button">
              Add section
            </Button>
          ) : undefined
        }
        description="Configure sections for a specific branch, academic year, and class."
        title="Sections"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <label className="space-y-2 text-sm font-medium" htmlFor="section-branch">
          Branch
          <select
            className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            id="section-branch"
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

        <label
          className="space-y-2 text-sm font-medium"
          htmlFor="section-academic-year"
        >
          Academic year
          <select
            className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            id="section-academic-year"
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

        <label className="space-y-2 text-sm font-medium" htmlFor="section-class">
          Class
          <select
            className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            id="section-class"
            onChange={(event) => setSelectedClassId(event.target.value)}
            value={classId ?? ""}
          >
            {classes.map((schoolClass: SchoolClass) => (
              <option key={schoolClass.id} value={schoolClass.id}>
                {schoolClass.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {actionError ? (
        <ErrorState description={actionError} title="Section change failed" />
      ) : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingSection ? `Edit ${editingSection.name}` : "Add section"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {academicYears.find((year) => year.id === academicYearId)?.name} · {classes.find((schoolClass) => schoolClass.id === classId)?.name}
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="space-y-2 text-sm font-medium" htmlFor="section-name">
              Name
              <Input id="section-name" {...form.register("name")} />
              <FormMessage
                id="section-name-error"
                message={form.formState.errors.name?.message}
              />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="section-code">
              Code
              <Input id="section-code" {...form.register("code")} />
              <FormMessage
                id="section-code-error"
                message={form.formState.errors.code?.message}
              />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="section-capacity">
              Capacity
              <Input id="section-capacity" min="1" type="number" {...form.register("capacity")} />
              <FormMessage
                id="section-capacity-error"
                message={form.formState.errors.capacity?.message}
              />
            </label>
          </div>
          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending
                ? "Saving…"
                : editingSection
                  ? "Save changes"
                  : "Create section"}
            </Button>
            <Button
              disabled={saveMutation.isPending}
              onClick={() => {
                setEditingSection(null);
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

      {sections.length === 0 ? (
        <EmptyState
          description="Create the first section for the selected academic year and class."
          title="No sections found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Section</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Capacity</th>
                <th className="px-4 py-3">Class teacher</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sections.map((section) => (
                <tr key={section.id}>
                  <td className="px-4 py-4 font-medium">{section.name}</td>
                  <td className="px-4 py-4 text-muted-foreground">
                    {section.code ?? "—"}
                  </td>
                  <td className="px-4 py-4">{section.capacity ?? "—"}</td>
                  <td className="px-4 py-4">
                    {canUpdate && section.status === "ACTIVE" ? (
                      <select
                        aria-label={`Class teacher for section ${section.name}`}
                        className="block h-9 w-full min-w-48 border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50"
                        disabled={classTeacherMutation.isPending || teachersQuery.isPending}
                        onChange={(event) =>
                          classTeacherMutation.mutate({
                            section,
                            employeeId: event.target.value || null,
                          })
                        }
                        value={section.classTeacher?.id ?? ""}
                      >
                        <option value="">— Not assigned —</option>
                        {section.classTeacher &&
                        !teachers.some((teacher) => teacher.id === section.classTeacher?.id) ? (
                          <option value={section.classTeacher.id}>
                            {formatClassTeacher(section)}
                          </option>
                        ) : null}
                        {teachers.map((teacher) => (
                          <option key={teacher.id} value={teacher.id}>
                            {teacher.fullName} ({teacher.employeeNo})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className={section.classTeacher ? "" : "text-muted-foreground"}>
                        {section.classTeacher ? formatClassTeacher(section) : "—"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        section.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {section.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button
                          onClick={() => openEdit(section)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Edit
                        </Button>
                      ) : null}
                      {section.status === "ACTIVE" && canDeactivate ? (
                        <ConfirmActionButton
                          disabled={statusMutation.isPending}
                          onConfirm={() =>
                            statusMutation.mutate({ section, action: "deactivate" })
                          }
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Deactivate
                        </ConfirmActionButton>
                      ) : null}
                      {section.status === "INACTIVE" && canUpdate ? (
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({ section, action: "activate" })
                          }
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Activate
                        </Button>
                      ) : null}
                    </div>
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

export { SectionManagement, sectionFormSchema };
export type { SectionFormValues };

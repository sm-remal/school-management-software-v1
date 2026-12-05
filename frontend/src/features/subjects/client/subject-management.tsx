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
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  createSubject,
  listSubjects,
  setSubjectStatus,
  updateSubject,
} from "./subject-api";
import type { Subject } from "../types/subject.types";

const subjectFormSchema = z.object({
  name: z.string().trim().min(1, "Subject name is required").max(120),
  code: z
    .string()
    .trim()
    .min(1, "Subject code is required")
    .max(40)
    .regex(/^[A-Z0-9][A-Z0-9_-]*$/, "Use uppercase letters, numbers, hyphens, or underscores"),
  abbreviation: z.string().trim().max(40),
  description: z.string().trim().max(2_000),
  isHifz: z.boolean(),
});

type SubjectFormValues = z.input<typeof subjectFormSchema>;

const emptyFormValues: SubjectFormValues = {
  name: "",
  code: "",
  abbreviation: "",
  description: "",
  isHifz: false,
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The subject change could not be completed. Please try again.";

const SubjectManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("academic-setup.create");
  const canUpdate = permissionCodes.includes("academic-setup.update");
  const canDeactivate = permissionCodes.includes("academic-setup.deactivate");

  const form = useForm<SubjectFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(subjectFormSchema),
  });

  const subjectsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.subjects.list(branchId ?? ""),
    queryFn: () => listSubjects(branchId ?? "", accessToken ?? ""),
  });

  const refresh = async (): Promise<void> => {
    if (branchId) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.subjects.list(branchId),
      });
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (values: SubjectFormValues) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or branch selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const data = subjectFormSchema.parse(values);
      const input = {
        ...data,
        abbreviation: data.abbreviation || null,
        description: data.description || null,
      };

      return editingSubject
        ? updateSubject(branchId, editingSubject.id, input, accessToken, csrfToken)
        : createSubject(branchId, input, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
      setEditingSubject(null);
      setIsFormOpen(false);
      form.reset(emptyFormValues);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      subject,
      action,
    }: {
      subject: Subject;
      action: "activate" | "deactivate";
    }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return setSubjectStatus(branchId, subject.id, action, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refresh();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const openCreate = (): void => {
    setActionError(null);
    setEditingSubject(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEdit = (subject: Subject): void => {
    setActionError(null);
    setEditingSubject(subject);
    form.reset({
      name: subject.name,
      code: subject.code,
      abbreviation: subject.abbreviation ?? "",
      description: subject.description ?? "",
      isHifz: subject.isHifz,
    });
    setIsFormOpen(true);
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

  if (subjectsQuery.isPending) {
    return <LoadingState label="Loading subjects" />;
  }

  if (subjectsQuery.isError) {
    return (
      <ErrorState
        description={getErrorMessage(subjectsQuery.error)}
        title="Subjects could not be loaded"
      />
    );
  }

  const subjects = subjectsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreate} type="button">
              Add subject
            </Button>
          ) : undefined
        }
        description="Manage the subject master for each branch. Class-wise assignment is configured separately."
        title="Subjects"
      />

      <label className="block max-w-sm space-y-2 text-sm font-medium" htmlFor="subject-branch">
        Branch
        <select
          className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="subject-branch"
          onChange={(event) => setSelectedBranchId(event.target.value)}
          value={branchId ?? ""}
        >
          {assignedBranches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>
      </label>

      {actionError ? (
        <ErrorState description={actionError} title="Subject change failed" />
      ) : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingSubject ? `Edit ${editingSubject.name}` : "Add subject"}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="space-y-2 text-sm font-medium" htmlFor="subject-name">
              Name
              <Input id="subject-name" {...form.register("name")} />
              <FormMessage
                id="subject-name-error"
                message={form.formState.errors.name?.message}
              />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="subject-code">
              Code
              <Input id="subject-code" {...form.register("code")} />
              <FormMessage
                id="subject-code-error"
                message={form.formState.errors.code?.message}
              />
            </label>
            <label
              className="space-y-2 text-sm font-medium"
              htmlFor="subject-abbreviation"
            >
              Abbreviation
              <Input id="subject-abbreviation" {...form.register("abbreviation")} />
              <FormMessage
                id="subject-abbreviation-error"
                message={form.formState.errors.abbreviation?.message}
              />
            </label>
          </div>
          <label className="block max-w-2xl space-y-2 text-sm font-medium" htmlFor="subject-description">
            Description
            <textarea
              className="min-h-24 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              id="subject-description"
              {...form.register("description")}
            />
            <FormMessage
              id="subject-description-error"
              message={form.formState.errors.description?.message}
            />
          </label>
          <label className="flex items-center gap-2 text-sm font-medium" htmlFor="subject-is-hifz">
            <input id="subject-is-hifz" type="checkbox" {...form.register("isHifz")} />
            Hifz subject
          </label>
          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending
                ? "Saving…"
                : editingSubject
                  ? "Save changes"
                  : "Create subject"}
            </Button>
            <Button
              disabled={saveMutation.isPending}
              onClick={() => {
                setEditingSubject(null);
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

      {subjects.length === 0 ? (
        <EmptyState
          description="Create the first subject for this branch."
          title="No subjects found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {subjects.map((subject) => (
                <tr key={subject.id}>
                  <td className="px-4 py-4">
                    <p className="font-medium">{subject.name}</p>
                    {subject.abbreviation ? (
                      <p className="text-xs text-muted-foreground">
                        {subject.abbreviation}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-4 text-muted-foreground">{subject.code}</td>
                  <td className="px-4 py-4">
                    {subject.isHifz ? (
                      <span className="bg-amber-100 px-2 py-1 text-xs text-amber-800">
                        HIFZ
                      </span>
                    ) : (
                      "General"
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        subject.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {subject.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button
                          onClick={() => openEdit(subject)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Edit
                        </Button>
                      ) : null}
                      {subject.status === "ACTIVE" && canDeactivate ? (
                        <ConfirmActionButton
                          disabled={statusMutation.isPending}
                          onConfirm={() =>
                            statusMutation.mutate({ subject, action: "deactivate" })
                          }
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Deactivate
                        </ConfirmActionButton>
                      ) : null}
                      {subject.status === "INACTIVE" && canUpdate ? (
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({ subject, action: "activate" })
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

export { SubjectManagement, subjectFormSchema };
export type { SubjectFormValues };

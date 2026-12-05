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
import type { Medium } from "../types/medium.types";
import {
  createMedium,
  listMediums,
  setMediumStatus,
  updateMedium,
} from "./medium-api";

const mediumFormSchema = z.object({
  name: z.string().trim().min(1, "Medium name is required").max(120),
  code: z
    .string()
    .trim()
    .min(1, "Medium code is required")
    .max(40)
    .regex(
      /^[A-Z0-9][A-Z0-9_-]*$/,
      "Use uppercase letters, numbers, hyphens, or underscores",
    ),
});

type MediumFormValues = z.input<typeof mediumFormSchema>;

const emptyFormValues: MediumFormValues = {
  name: "",
  code: "",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The medium change could not be completed. Please try again.";

const MediumManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, csrfToken, globalPermissionCodes } = useAuth();

  const [editingMedium, setEditingMedium] = useState<Medium | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const canRead = globalPermissionCodes.includes("academic-setup.read");
  const canCreate = globalPermissionCodes.includes("academic-setup.create");
  const canUpdate = globalPermissionCodes.includes("academic-setup.update");
  const canDeactivate = globalPermissionCodes.includes(
    "academic-setup.deactivate",
  );

  const form = useForm<MediumFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(mediumFormSchema),
  });

  const mediumsQuery = useQuery({
    enabled: canRead && accessToken !== null,
    queryKey: queryKeys.mediums.list(),
    queryFn: () => listMediums(accessToken ?? ""),
  });

  const refreshMediums = async (): Promise<void> => {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.mediums.list(),
    });
  };

  const closeForm = (): void => {
    setEditingMedium(null);
    setIsFormOpen(false);
    form.reset(emptyFormValues);
  };

  const openCreateForm = (): void => {
    setActionError(null);
    setEditingMedium(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEditForm = (medium: Medium): void => {
    setActionError(null);
    setEditingMedium(medium);
    form.reset({
      name: medium.name,
      code: medium.code,
    });
    setIsFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: MediumFormValues) => {
      if (!accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const input = mediumFormSchema.parse(values);

      if (editingMedium) {
        return updateMedium(
          editingMedium.id,
          input,
          accessToken,
          csrfToken,
        );
      }

      return createMedium(input, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshMediums();
      setActionError(null);
      closeForm();
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      medium,
      action,
    }: {
      medium: Medium;
      action: "activate" | "deactivate";
    }) => {
      if (!accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return setMediumStatus(
        medium.id,
        action,
        accessToken,
        csrfToken,
      );
    },
    onSuccess: async () => {
      await refreshMediums();
      setActionError(null);
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  if (!accessToken) {
    return (
      <ErrorState
        description="Refresh the page and sign in again if needed."
        title="Session is not ready"
      />
    );
  }

  if (!canRead) {
    return (
      <ErrorState
        description="Medium configuration is available only to authorized global administrators."
        title="Organization-wide access required"
      />
    );
  }

  if (mediumsQuery.isPending) {
    return <LoadingState label="Loading mediums" />;
  }

  if (mediumsQuery.isError) {
    return (
      <ErrorState
        description={getErrorMessage(mediumsQuery.error)}
        title="Mediums could not be loaded"
      />
    );
  }

  const mediums = mediumsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreateForm} type="button">
              Add medium
            </Button>
          ) : undefined
        }
        description="Manage the organization-wide language and curriculum mediums used by academic records."
        title="Mediums"
      />

      {actionError ? (
        <ErrorState description={actionError} title="Medium change failed" />
      ) : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingMedium ? `Edit ${editingMedium.name}` : "Add medium"}
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <label
              className="space-y-2 text-sm font-medium"
              htmlFor="medium-name"
            >
              Name
              <Input id="medium-name" {...form.register("name")} />
              <FormMessage
                id="medium-name-error"
                message={form.formState.errors.name?.message}
              />
            </label>

            <label
              className="space-y-2 text-sm font-medium"
              htmlFor="medium-code"
            >
              Code
              <Input id="medium-code" {...form.register("code")} />
              <FormMessage
                id="medium-code-error"
                message={form.formState.errors.code?.message}
              />
            </label>
          </div>

          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending
                ? "Saving…"
                : editingMedium
                  ? "Save changes"
                  : "Create medium"}
            </Button>
            <Button
              disabled={saveMutation.isPending}
              onClick={closeForm}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {mediums.length === 0 ? (
        <EmptyState
          description="Create the first organization-wide academic medium."
          title="No mediums found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Medium</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {mediums.map((medium) => (
                <tr key={medium.id}>
                  <td className="px-4 py-4 font-medium">{medium.name}</td>
                  <td className="px-4 py-4 text-muted-foreground">
                    {medium.code}
                  </td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        medium.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {medium.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button
                          onClick={() => openEditForm(medium)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Edit
                        </Button>
                      ) : null}

                      {medium.status === "ACTIVE" && canDeactivate ? (
                        <ConfirmActionButton
                          disabled={statusMutation.isPending}
                          onConfirm={() =>
                            statusMutation.mutate({
                              medium,
                              action: "deactivate",
                            })
                          }
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Deactivate
                        </ConfirmActionButton>
                      ) : null}

                      {medium.status === "INACTIVE" && canUpdate ? (
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              medium,
                              action: "activate",
                            })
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

export { MediumManagement, mediumFormSchema };
export type { MediumFormValues };

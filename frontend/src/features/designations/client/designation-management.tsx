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
import type { Designation } from "../types/designation.types";
import {
  createDesignation,
  listDesignations,
  setDesignationStatus,
  updateDesignation,
} from "./designation-api";

const designationFormSchema = z.object({
  name: z.string().trim().min(1, "Designation name is required").max(120),
});

type DesignationFormValues = z.input<typeof designationFormSchema>;

const emptyFormValues: DesignationFormValues = {
  name: "",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The designation change could not be completed. Please try again.";

const DesignationManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();

  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [editingDesignation, setEditingDesignation] = useState<Designation | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("employees.create");
  const canUpdate = permissionCodes.includes("employees.update");
  const canDeactivate = permissionCodes.includes("employees.deactivate");

  const form = useForm<DesignationFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(designationFormSchema),
  });

  const designationsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.designations.list(branchId ?? ""),
    queryFn: () => listDesignations(branchId ?? "", accessToken ?? ""),
  });

  const refreshDesignations = async (): Promise<void> => {
    if (!branchId) {
      return;
    }

    await queryClient.invalidateQueries({
      queryKey: queryKeys.designations.list(branchId),
    });
  };

  const closeForm = (): void => {
    setEditingDesignation(null);
    setIsFormOpen(false);
    form.reset(emptyFormValues);
  };

  const openCreateForm = (): void => {
    setActionError(null);
    setEditingDesignation(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEditForm = (designation: Designation): void => {
    setActionError(null);
    setEditingDesignation(designation);
    form.reset({ name: designation.name });
    setIsFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: DesignationFormValues) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or branch selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const input = designationFormSchema.parse(values);

      if (editingDesignation) {
        return updateDesignation(
          branchId,
          editingDesignation.id,
          input,
          accessToken,
          csrfToken,
        );
      }

      return createDesignation(branchId, input, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshDesignations();
      setActionError(null);
      closeForm();
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      designation,
      action,
    }: {
      designation: Designation;
      action: "activate" | "deactivate";
    }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return setDesignationStatus(
        branchId,
        designation.id,
        action,
        accessToken,
        csrfToken,
      );
    },
    onSuccess: async () => {
      await refreshDesignations();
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

  if (assignedBranches.length === 0) {
    return (
      <EmptyState
        description="No active branch is assigned to this account."
        title="No branch access"
      />
    );
  }

  if (designationsQuery.isPending) {
    return <LoadingState label="Loading designations" />;
  }

  if (designationsQuery.isError) {
    return (
      <ErrorState
        description={getErrorMessage(designationsQuery.error)}
        title="Designations could not be loaded"
      />
    );
  }

  const designations = designationsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreateForm} type="button">
              Add designation
            </Button>
          ) : undefined
        }
        description="Manage the branch-specific designation list used by staff records."
        title="Designations"
      />

      <label
        className="block max-w-sm space-y-2 text-sm font-medium"
        htmlFor="designation-branch"
      >
        Branch
        <select
          className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="designation-branch"
          onChange={(event) => {
            setSelectedBranchId(event.target.value);
            closeForm();
          }}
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
        <ErrorState description={actionError} title="Designation change failed" />
      ) : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingDesignation ? `Edit ${editingDesignation.name}` : "Add designation"}
          </h2>

          <label
            className="block max-w-lg space-y-2 text-sm font-medium"
            htmlFor="designation-name"
          >
            Name
            <Input id="designation-name" {...form.register("name")} />
            <FormMessage
              id="designation-name-error"
              message={form.formState.errors.name?.message}
            />
          </label>

          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending
                ? "Saving…"
                : editingDesignation
                  ? "Save changes"
                  : "Create designation"}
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

      {designations.length === 0 ? (
        <EmptyState
          description="Create the first designation for this branch."
          title="No designations found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Designation</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {designations.map((designation) => (
                <tr key={designation.id}>
                  <td className="px-4 py-4 font-medium">{designation.name}</td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        designation.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {designation.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button
                          onClick={() => openEditForm(designation)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Edit
                        </Button>
                      ) : null}

                      {designation.status === "ACTIVE" && canDeactivate ? (
                        <ConfirmActionButton
                          disabled={statusMutation.isPending}
                          onConfirm={() =>
                            statusMutation.mutate({
                              designation,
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

                      {designation.status === "INACTIVE" && canUpdate ? (
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              designation,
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

export { DesignationManagement, designationFormSchema };
export type { DesignationFormValues };

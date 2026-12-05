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
import type { Department } from "../types/department.types";
import {
  createDepartment,
  listDepartments,
  setDepartmentStatus,
  updateDepartment,
} from "./department-api";

const departmentFormSchema = z.object({
  name: z.string().trim().min(1, "Department name is required").max(120),
});

type DepartmentFormValues = z.input<typeof departmentFormSchema>;

const emptyFormValues: DepartmentFormValues = {
  name: "",
};

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The department change could not be completed. Please try again.";

const DepartmentManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();

  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("employees.create");
  const canUpdate = permissionCodes.includes("employees.update");
  const canDeactivate = permissionCodes.includes("employees.deactivate");

  const form = useForm<DepartmentFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(departmentFormSchema),
  });

  const departmentsQuery = useQuery({
    enabled: branchId !== null && accessToken !== null,
    queryKey: queryKeys.departments.list(branchId ?? ""),
    queryFn: () => listDepartments(branchId ?? "", accessToken ?? ""),
  });

  const refreshDepartments = async (): Promise<void> => {
    if (!branchId) {
      return;
    }

    await queryClient.invalidateQueries({
      queryKey: queryKeys.departments.list(branchId),
    });
  };

  const closeForm = (): void => {
    setEditingDepartment(null);
    setIsFormOpen(false);
    form.reset(emptyFormValues);
  };

  const openCreateForm = (): void => {
    setActionError(null);
    setEditingDepartment(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEditForm = (department: Department): void => {
    setActionError(null);
    setEditingDepartment(department);
    form.reset({ name: department.name });
    setIsFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: DepartmentFormValues) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or branch selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const input = departmentFormSchema.parse(values);

      if (editingDepartment) {
        return updateDepartment(
          branchId,
          editingDepartment.id,
          input,
          accessToken,
          csrfToken,
        );
      }

      return createDepartment(branchId, input, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshDepartments();
      setActionError(null);
      closeForm();
    },
    onError: (error) => {
      setActionError(getErrorMessage(error));
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      department,
      action,
    }: {
      department: Department;
      action: "activate" | "deactivate";
    }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return setDepartmentStatus(
        branchId,
        department.id,
        action,
        accessToken,
        csrfToken,
      );
    },
    onSuccess: async () => {
      await refreshDepartments();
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

  if (departmentsQuery.isPending) {
    return <LoadingState label="Loading departments" />;
  }

  if (departmentsQuery.isError) {
    return (
      <ErrorState
        description={getErrorMessage(departmentsQuery.error)}
        title="Departments could not be loaded"
      />
    );
  }

  const departments = departmentsQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreateForm} type="button">
              Add department
            </Button>
          ) : undefined
        }
        description="Manage the branch-specific department list used by staff records."
        title="Departments"
      />

      <label
        className="block max-w-sm space-y-2 text-sm font-medium"
        htmlFor="department-branch"
      >
        Branch
        <select
          className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          id="department-branch"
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
        <ErrorState description={actionError} title="Department change failed" />
      ) : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingDepartment ? `Edit ${editingDepartment.name}` : "Add department"}
          </h2>

          <label
            className="block max-w-lg space-y-2 text-sm font-medium"
            htmlFor="department-name"
          >
            Name
            <Input id="department-name" {...form.register("name")} />
            <FormMessage
              id="department-name-error"
              message={form.formState.errors.name?.message}
            />
          </label>

          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending
                ? "Saving…"
                : editingDepartment
                  ? "Save changes"
                  : "Create department"}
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

      {departments.length === 0 ? (
        <EmptyState
          description="Create the first department for this branch."
          title="No departments found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {departments.map((department) => (
                <tr key={department.id}>
                  <td className="px-4 py-4 font-medium">{department.name}</td>
                  <td className="px-4 py-4">
                    <span
                      className={
                        department.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                      }
                    >
                      {department.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button
                          onClick={() => openEditForm(department)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Edit
                        </Button>
                      ) : null}

                      {department.status === "ACTIVE" && canDeactivate ? (
                        <ConfirmActionButton
                          disabled={statusMutation.isPending}
                          onConfirm={() =>
                            statusMutation.mutate({
                              department,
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

                      {department.status === "INACTIVE" && canUpdate ? (
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() =>
                            statusMutation.mutate({
                              department,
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

export { DepartmentManagement, departmentFormSchema };
export type { DepartmentFormValues };

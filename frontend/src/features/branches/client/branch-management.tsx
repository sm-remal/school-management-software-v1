"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ConfirmActionButton, EmptyState, ErrorState, FormMessage, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { activateBranch, createBranch, deactivateBranch, listBranches, updateBranch } from "./branch-api";
import type { Branch } from "../types/branch.types";

const optionalText = z.string().trim().max(500).transform((value) => value || null).optional();

const branchFormSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Branch code is required")
    .max(40)
    .regex(/^[A-Z0-9][A-Z0-9_-]*$/, "Use uppercase letters, numbers, hyphens, or underscores"),
  name: z.string().trim().min(1, "Branch name is required").max(160),
  email: optionalText.refine(
    (value) => value === undefined || value === null || z.email().safeParse(value).success,
    "Enter a valid email address",
  ),
  phone: z.string().trim().max(40).transform((value) => value || null).optional(),
  address: optionalText,
  city: z.string().trim().max(120).transform((value) => value || null).optional(),
});

type BranchFormValues = z.input<typeof branchFormSchema>;
type ParsedBranchFormValues = z.output<typeof branchFormSchema>;

const emptyFormValues: BranchFormValues = {
  code: "",
  name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
};

const getErrorMessage = (error: unknown): string => {
  if (error instanceof ApiError) {
    if (error.code === "GLOBAL_BRANCH_SCOPE_REQUIRED") {
      return "Only a System Admin with organization-wide branch access can make this change.";
    }

    return error.message;
  }

  return "The branch change could not be completed. Please try again.";
};

const statusClassName = (status: Branch["status"]): string =>
  status === "ACTIVE"
    ? "bg-green-100 text-green-800"
    : "bg-muted text-muted-foreground";

const BranchManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, csrfToken, globalPermissionCodes } = useAuth();
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const canCreate = globalPermissionCodes.includes("branches.create");
  const canUpdate = globalPermissionCodes.includes("branches.update");
  const canDeactivate = globalPermissionCodes.includes("branches.deactivate");
  const form = useForm<BranchFormValues, unknown, ParsedBranchFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(branchFormSchema),
  });
  const branchesQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.branches.list(),
    queryFn: () => listBranches(accessToken ?? ""),
  });

  const refreshBranches = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.branches.list() });
  };

  const saveMutation = useMutation({
    mutationFn: async (values: ParsedBranchFormValues) => {
      if (!accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready. Please refresh and try again.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const data = {
        name: values.name,
        email: values.email ?? null,
        phone: values.phone ?? null,
        address: values.address ?? null,
        city: values.city ?? null,
      };

      if (editingBranch) {
        return updateBranch(editingBranch.id, data, accessToken, csrfToken);
      }

      return createBranch({ ...data, code: values.code }, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshBranches();
      setActionError(null);
      setEditingBranch(null);
      setIsFormOpen(false);
      form.reset(emptyFormValues);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: async ({ branch, status }: { branch: Branch; status: "ACTIVE" | "INACTIVE" }) => {
      if (!accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready. Please refresh and try again.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return status === "ACTIVE"
        ? activateBranch(branch.id, accessToken, csrfToken)
        : deactivateBranch(branch.id, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshBranches();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const openCreateForm = (): void => {
    setActionError(null);
    setEditingBranch(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  const openEditForm = (branch: Branch): void => {
    setActionError(null);
    setEditingBranch(branch);
    form.reset({
      code: branch.code,
      name: branch.name,
      email: branch.email ?? "",
      phone: branch.phone ?? "",
      address: branch.address ?? "",
      city: branch.city ?? "",
    });
    setIsFormOpen(true);
  };

  const closeForm = (): void => {
    setEditingBranch(null);
    form.reset(emptyFormValues);
    setIsFormOpen(false);
  };

  const changeStatus = (branch: Branch, status: "ACTIVE" | "INACTIVE"): void => {
    const action = status === "ACTIVE" ? "activate" : "deactivate";
    if (!window.confirm(`Are you sure you want to ${action} ${branch.name}?`)) {
      return;
    }

    statusMutation.mutate({ branch, status });
  };

  if (!accessToken) {
    return (
      <ErrorState
        description="Your authenticated session does not contain an access token. Refresh the page and sign in again if needed."
        title="Session is not ready"
      />
    );
  }

  if (branchesQuery.isPending) {
    return <LoadingState label="Loading authorized branches" />;
  }

  if (branchesQuery.isError) {
    return (
      <ErrorState
        action={
          <Button onClick={() => void branchesQuery.refetch()} type="button" variant="outline">
            Try again
          </Button>
        }
        description={getErrorMessage(branchesQuery.error)}
        title="Branches could not be loaded"
      />
    );
  }

  const branches = branchesQuery.data.data;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreateForm} type="button">
              Add branch
            </Button>
          ) : undefined
        }
        description="Manage the organization’s campuses and their contact details. Branch codes and the Head Office designation are controlled during initial setup."
        title="Branch management"
      />

      {actionError ? <ErrorState description={actionError} title="Branch change failed" /> : null}

      {isFormOpen ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <div>
            <h2 className="font-heading text-lg font-semibold text-foreground">
              {editingBranch ? `Edit ${editingBranch.name}` : "Add a branch"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {editingBranch
                ? "Branch codes cannot be changed after creation."
                : "Use the institution’s approved branch code and contact details."}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-2 text-sm font-medium" htmlFor="branch-code">
              Branch code
              <input
                autoComplete="off"
                className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-muted"
                disabled={editingBranch !== null}
                id="branch-code"
                {...form.register("code")}
              />
              <FormMessage id="branch-code-error" message={form.formState.errors.code?.message} />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="branch-name">
              Branch name
              <input
                className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                id="branch-name"
                {...form.register("name")}
              />
              <FormMessage id="branch-name-error" message={form.formState.errors.name?.message} />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="branch-email">
              Email
              <input
                className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                id="branch-email"
                type="email"
                {...form.register("email")}
              />
              <FormMessage id="branch-email-error" message={form.formState.errors.email?.message} />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="branch-phone">
              Phone
              <input
                className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                id="branch-phone"
                type="tel"
                {...form.register("phone")}
              />
              <FormMessage id="branch-phone-error" message={form.formState.errors.phone?.message} />
            </label>
            <label className="space-y-2 text-sm font-medium" htmlFor="branch-city">
              City
              <input
                className="block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                id="branch-city"
                {...form.register("city")}
              />
              <FormMessage id="branch-city-error" message={form.formState.errors.city?.message} />
            </label>
            <label className="space-y-2 text-sm font-medium sm:col-span-2" htmlFor="branch-address">
              Address
              <textarea
                className="block min-h-20 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                id="branch-address"
                {...form.register("address")}
              />
              <FormMessage id="branch-address-error" message={form.formState.errors.address?.message} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={saveMutation.isPending} type="submit">
              {saveMutation.isPending ? "Saving…" : editingBranch ? "Save changes" : "Create branch"}
            </Button>
            <Button disabled={saveMutation.isPending} onClick={closeForm} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {branches.length === 0 ? (
        <EmptyState
          description="No branches are available in your authorized scope."
          title="No branches found"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3" scope="col">Branch</th>
                <th className="px-4 py-3" scope="col">Contact</th>
                <th className="px-4 py-3" scope="col">Status</th>
                <th className="px-4 py-3 text-right" scope="col">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {branches.map((branch) => (
                <tr key={branch.id}>
                  <td className="px-4 py-4">
                    <p className="font-medium text-foreground">{branch.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {branch.code}{branch.isHeadOffice ? " · Head Office" : ""}
                    </p>
                  </td>
                  <td className="px-4 py-4 text-muted-foreground">
                    <p>{branch.email ?? "No email"}</p>
                    <p className="mt-1">{branch.phone ?? branch.city ?? "No contact details"}</p>
                  </td>
                  <td className="px-4 py-4">
                    <span className={`inline-flex px-2 py-1 text-xs font-medium ${statusClassName(branch.status)}`}>
                      {branch.status}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-2">
                      {canUpdate ? (
                        <Button onClick={() => openEditForm(branch)} size="sm" type="button" variant="outline">
                          Edit
                        </Button>
                      ) : null}
                      {branch.status === "ACTIVE" && canDeactivate ? (
                        <ConfirmActionButton
                          disabled={statusMutation.isPending}
                          onConfirm={() => changeStatus(branch, "INACTIVE")}
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Deactivate
                        </ConfirmActionButton>
                      ) : null}
                      {branch.status === "INACTIVE" && canUpdate ? (
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() => changeStatus(branch, "ACTIVE")}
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

export { BranchManagement, branchFormSchema };
export type { BranchFormValues };

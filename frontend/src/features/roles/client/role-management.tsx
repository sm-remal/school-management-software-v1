"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import type { RoleRecord } from "../types/role.types";
import { PermissionMatrix } from "./permission-matrix";
import { createRole, deleteRole, listPermissionGroups, listRoles, updateRole } from "./role-api";

const messageOf = (error: unknown): string => {
  if (!(error instanceof ApiError)) return "The role could not be saved. Please try again.";
  const issues = (error.details as { issues?: { message?: string }[] } | undefined)?.issues;
  return issues?.[0]?.message ?? error.message;
};

type Draft = {
  id: string | null;
  code: string;
  name: string;
  description: string;
  permissionCodes: string[];
  isSystem: boolean;
  userCount: number;
};

const toDraft = (role: RoleRecord | null): Draft => ({
  id: role?.id ?? null,
  code: role?.code ?? "",
  name: role?.name ?? "",
  description: role?.description ?? "",
  permissionCodes: [...(role?.permissionCodes ?? [])],
  isSystem: role?.isSystem ?? false,
  userCount: role?.userCount ?? 0,
});

const RoleManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, csrfToken, globalPermissionCodes, permissionCodes } = useAuth();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Roles apply to every branch, so editing needs an organization-wide grant.
  const canCreate = globalPermissionCodes.includes("roles-permissions.create");
  const canUpdate = globalPermissionCodes.includes("roles-permissions.update");
  const grantable = new Set(globalPermissionCodes);

  const rolesQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.roles.list(),
    queryFn: () => listRoles(accessToken ?? ""),
  });
  const groupsQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.roles.permissions(),
    queryFn: () => listPermissionGroups(accessToken ?? ""),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const requireCsrf = (): string => {
    if (!csrfToken) throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    return csrfToken;
  };

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.roles.all() });
    // The role picker on the Users page lists the same roles.
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.roles() });
  };

  const saveMutation = useMutation({
    mutationFn: (value: Draft) => {
      const common = {
        name: value.name.trim(),
        description: value.description.trim() || null,
        permissionCodes: value.permissionCodes,
      };
      return value.id
        ? updateRole(value.id, common, accessToken ?? "", requireCsrf())
        : createRole({ ...common, code: value.code.trim() }, accessToken ?? "", requireCsrf());
    },
    onSuccess: async (response) => {
      setError(null);
      setNotice(`Saved "${response.data.name}".`);
      setDraft(null);
      await refresh();
    },
    onError: (mutationError) => setError(messageOf(mutationError)),
  });

  const deleteMutation = useMutation({
    mutationFn: (roleId: string) => deleteRole(roleId, accessToken ?? "", requireCsrf()),
    onSuccess: async () => {
      setError(null);
      setNotice("Role deleted.");
      setDraft(null);
      await refresh();
    },
    onError: (mutationError) => setError(messageOf(mutationError)),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (rolesQuery.isPending || groupsQuery.isPending) return <LoadingState label="Loading roles" />;
  if (rolesQuery.isError || groupsQuery.isError) {
    return <ErrorState description={messageOf(rolesQuery.error ?? groupsQuery.error)} title="Roles could not be loaded" />;
  }

  const roles = rolesQuery.data.data;
  const groups = groupsQuery.data.data;
  const editable = draft ? !draft.isSystem && (draft.id ? canUpdate : canCreate) : false;

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button
              className="bg-green-600 text-white hover:bg-green-700"
              onClick={() => {
                setNotice(null);
                setError(null);
                setDraft(toDraft(null));
              }}
              type="button"
            >
              Add role
            </Button>
          ) : undefined
        }
        description="A role is a named set of permissions. Give roles to users on the Users page, for one branch or for the whole organization."
        title="Roles"
      />

      {!canCreate && !canUpdate && permissionCodes.includes("roles-permissions.update") ? (
        <p className="border border-border bg-muted/40 p-3 text-sm">
          Roles apply to every branch, so only an organization-wide administrator can change them.
        </p>
      ) : null}
      {notice ? (
        <p className="border border-green-300 bg-green-50 p-3 text-sm text-green-900" role="status">
          {notice}
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Role not saved" /> : null}

      {draft ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            saveMutation.mutate(draft);
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-heading text-lg font-semibold">
              {draft.id ? (editable ? `Edit ${draft.name}` : draft.name) : "New role"}
            </h2>
            {draft.isSystem ? (
              <span className="bg-blue-100 px-2 py-1 text-xs text-blue-800">System role · read-only</span>
            ) : null}
          </div>
          {draft.id && draft.userCount > 0 && editable ? (
            <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              This role is given {draft.userCount} time{draft.userCount === 1 ? "" : "s"}. Changes apply to those users
              immediately.
            </p>
          ) : null}
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block space-y-2 text-sm font-medium" htmlFor="role-name">
              <span className="block">Name *</span>
              <Input
                disabled={!editable}
                id="role-name"
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Admission clerk"
                value={draft.name}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="role-code">
              <span className="block">Code *</span>
              <Input
                disabled={!editable || draft.id !== null}
                id="role-code"
                onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })}
                placeholder="ADMISSION_CLERK"
                value={draft.code}
              />
              <span className="block text-xs font-normal text-muted-foreground">
                Capital letters, digits, underscores. Cannot be changed later.
              </span>
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="role-description">
              <span className="block">Description</span>
              <Input
                disabled={!editable}
                id="role-description"
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                value={draft.description}
              />
            </label>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">
              Permissions ({draft.permissionCodes.length} selected)
            </p>
            {editable ? (
              <p className="text-xs text-muted-foreground">
                Greyed-out boxes are permissions you do not hold yourself; you cannot add them to a role.
              </p>
            ) : null}
            <PermissionMatrix
              grantable={grantable}
              groups={groups}
              onChange={(codes) => setDraft({ ...draft, permissionCodes: codes })}
              readOnly={!editable}
              selected={draft.permissionCodes}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {editable ? (
              <Button
                disabled={
                  saveMutation.isPending ||
                  draft.name.trim().length < 2 ||
                  draft.code.trim().length < 2 ||
                  draft.permissionCodes.length === 0
                }
                type="submit"
              >
                {saveMutation.isPending ? "Saving…" : draft.id ? "Save changes" : "Create role"}
              </Button>
            ) : null}
            <Button onClick={() => setDraft(null)} type="button" variant="outline">
              {editable ? "Cancel" : "Close"}
            </Button>
            {editable && draft.id && draft.userCount === 0 ? (
              <ConfirmActionButton
                disabled={deleteMutation.isPending}
                onConfirm={() => {
                  if (draft.id) deleteMutation.mutate(draft.id);
                }}
                type="button"
                variant="destructive"
              >
                Delete role
              </ConfirmActionButton>
            ) : null}
          </div>
        </form>
      ) : null}

      {roles.length === 0 ? (
        <EmptyState description="Create the first role." title="No roles" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Permissions</th>
                <th className="px-4 py-3">Given to</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {roles.map((role) => (
                <tr className={draft?.id === role.id ? "bg-blue-50" : ""} key={role.id}>
                  <td className="px-4 py-3 font-medium">
                    {role.name}
                    {role.isSystem ? (
                      <span className="ml-2 bg-blue-100 px-1.5 py-0.5 text-xs text-blue-800">System</span>
                    ) : null}
                    {role.description ? (
                      <span className="block text-xs font-normal text-muted-foreground">{role.description}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{role.code}</td>
                  <td className="px-4 py-3">{role.permissionCodes.length}</td>
                  <td className="px-4 py-3">{role.userCount}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      onClick={() => {
                        setNotice(null);
                        setError(null);
                        setDraft(toDraft(role));
                      }}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {!role.isSystem && canUpdate ? "Edit" : "View"}
                    </Button>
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

export { RoleManagement };

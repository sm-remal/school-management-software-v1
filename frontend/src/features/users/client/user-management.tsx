"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  type ManagedUser,
  type UserListParams,
  type UserStatus,
  statusLabels,
} from "../types/user.types";
import { TemporaryPasswordNotice } from "./temporary-password-notice";
import { createUser, listLinkableEmployees, listUsers } from "./user-api";
import { UserDetail } from "./user-detail";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

type ListMeta = Readonly<{ page: number; pageSize: number; total: number; totalPages: number }>;

const messageOf = (error: unknown): string => {
  if (!(error instanceof ApiError)) return "The request failed. Please try again.";
  const issues = (error.details as { issues?: { message?: string }[] } | undefined)?.issues;
  return issues?.[0]?.message ?? error.message;
};

const Field = ({ id, label, children }: Readonly<{ id: string; label: string; children: ReactNode }>) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
  </label>
);

type NewUserDraft = {
  name: string;
  email: string;
  phone: string;
  branchIds: string[];
  defaultBranchId: string;
  employeeId: string;
};

const UserManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes, user: actor } = useAuth();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [branchFilter, setBranchFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<NewUserDraft | null>(null);
  const [created, setCreated] = useState<{ user: ManagedUser; temporaryPassword: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canCreate = permissionCodes.includes("users.create");
  const params: UserListParams = {
    page,
    pageSize: 20,
    ...(appliedSearch ? { search: appliedSearch } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(branchFilter ? { branchId: branchFilter } : {}),
  };

  const usersQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.users.list(params),
    queryFn: () => listUsers(params, accessToken ?? ""),
    placeholderData: keepPreviousData,
  });
  const employeesQuery = useQuery({
    enabled: accessToken !== null && !!draft?.defaultBranchId && permissionCodes.includes("users.update"),
    queryKey: queryKeys.users.linkableEmployees(draft?.defaultBranchId ?? ""),
    queryFn: () => listLinkableEmployees(draft?.defaultBranchId ?? "", accessToken ?? ""),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) {
      throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    }
    return csrfToken;
  };

  const createMutation = useMutation({
    mutationFn: (input: NewUserDraft) =>
      createUser(
        {
          name: input.name.trim(),
          email: input.email.trim() || null,
          phone: input.phone.trim() || null,
          branchIds: input.branchIds,
          defaultBranchId: input.defaultBranchId,
          employeeId: input.employeeId || null,
        },
        accessToken ?? "",
        requireCsrf(),
      ),
    onSuccess: async (response) => {
      setError(null);
      setDraft(null);
      setCreated(response.data);
      setSelectedId(response.data.user.id);
      await queryClient.invalidateQueries({ queryKey: queryKeys.users.all() });
    },
    onError: (mutationError) => setError(messageOf(mutationError)),
  });

  if (!accessToken || !actor) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }

  const meta = usersQuery.data?.meta as ListMeta | undefined;
  const users = usersQuery.data?.data ?? [];
  if (meta && !usersQuery.isPlaceholderData && meta.totalPages > 0 && page > meta.totalPages) {
    setPage(meta.totalPages);
  }

  const openCreate = (): void => {
    const first = assignedBranches.find((branch) => branch.isDefault) ?? assignedBranches[0];
    setError(null);
    setCreated(null);
    setDraft({
      name: "",
      email: "",
      phone: "",
      branchIds: first ? [first.id] : [],
      defaultBranchId: first?.id ?? "",
      employeeId: "",
    });
  };

  const renderList = (): ReactNode => {
    if (usersQuery.isPending) return <LoadingState label="Loading users" />;
    if (usersQuery.isError) {
      return <ErrorState description={messageOf(usersQuery.error)} title="Users could not be loaded" />;
    }
    if (users.length === 0) {
      return <EmptyState description="No users match these filters." title="No users found" />;
    }
    return (
      <div className="space-y-3">
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Sign-in</th>
                <th className="px-4 py-3">Branches</th>
                <th className="px-4 py-3">Roles</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((row) => (
                <tr className={selectedId === row.id ? "bg-blue-50" : ""} key={row.id}>
                  <td className="px-4 py-3 font-medium">
                    {row.name}
                    {row.id === actor.id ? <span className="ml-1 text-xs text-muted-foreground">(you)</span> : null}
                    {row.employee ? (
                      <span className="block text-xs text-muted-foreground">{row.employee.employeeNo}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {[row.email, row.phone].filter(Boolean).join(" · ")}
                    {row.mustChangePassword ? (
                      <span className="block text-xs text-amber-700">Temporary password</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{row.branches.map((branch) => branch.name).join(", ") || "—"}</td>
                  <td className="px-4 py-3">
                    {row.roles
                      .map((grant) => `${grant.roleName}${grant.branchId ? ` (${grant.branchName})` : ""}`)
                      .join(", ") || <span className="text-muted-foreground">None</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        row.status === "ACTIVE"
                          ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                          : "bg-red-100 px-2 py-1 text-xs text-red-800"
                      }
                    >
                      {statusLabels[row.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      onClick={() => {
                        setCreated(null);
                        setSelectedId(row.id);
                      }}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Open
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {meta ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <p>
              Showing {(meta.page - 1) * meta.pageSize + 1}–{Math.min(meta.page * meta.pageSize, meta.total)} of{" "}
              {meta.total} users
            </p>
            <div className="flex gap-2">
              <Button
                disabled={page <= 1 || usersQuery.isFetching}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                size="sm"
                type="button"
                variant="outline"
              >
                Previous
              </Button>
              <Button
                disabled={page >= meta.totalPages || usersQuery.isFetching}
                onClick={() => setPage((current) => current + 1)}
                size="sm"
                type="button"
                variant="outline"
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreate} type="button">
              Add user
            </Button>
          ) : undefined
        }
        description="Create sign-in accounts for staff, give them branches and roles, and manage access."
        title="Users"
      />

      <form
        className="grid gap-4 md:grid-cols-4"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          setPage(1);
          setAppliedSearch(search.trim());
        }}
      >
        <Field id="user-search" label="Search">
          <Input
            className="h-10"
            id="user-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, email, phone"
            value={search}
          />
        </Field>
        <Field id="user-status" label="Status">
          <select
            className={selectClassName}
            id="user-status"
            onChange={(event) => {
              setPage(1);
              setStatusFilter(event.target.value as UserStatus | "");
            }}
            value={statusFilter}
          >
            <option value="">All</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="user-branch" label="Branch">
          <select
            className={selectClassName}
            id="user-branch"
            onChange={(event) => {
              setPage(1);
              setBranchFilter(event.target.value);
            }}
            value={branchFilter}
          >
            <option value="">All my branches</option>
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex items-end gap-2">
          <Button className="bg-blue-600 text-white hover:bg-blue-700" type="submit">
            Search
          </Button>
          <Button
            className="bg-red-600 text-white hover:bg-red-700"
            onClick={() => {
              setSearch("");
              setAppliedSearch("");
              setStatusFilter("");
              setBranchFilter("");
              setPage(1);
            }}
            type="button"
          >
            Clear filters
          </Button>
        </div>
      </form>

      {error ? <ErrorState description={error} title="User not created" /> : null}
      {created ? (
        <TemporaryPasswordNotice
          onDismiss={() => setCreated(null)}
          password={created.temporaryPassword}
          userName={created.user.name}
        />
      ) : null}

      {draft ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            createMutation.mutate(draft);
          }}
        >
          <h2 className="font-heading text-lg font-semibold">New user</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Field id="new-user-name" label="Full name *">
              <Input id="new-user-name" onChange={(event) => setDraft({ ...draft, name: event.target.value })} value={draft.name} />
            </Field>
            <Field id="new-user-email" label="Email">
              <Input
                id="new-user-email"
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                type="email"
                value={draft.email}
              />
            </Field>
            <Field id="new-user-phone" label="Phone">
              <Input
                id="new-user-phone"
                inputMode="tel"
                onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
                value={draft.phone}
              />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            The person signs in with the email or phone number. Give at least one.
          </p>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Branches *</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {assignedBranches.map((branch) => {
                const checked = draft.branchIds.includes(branch.id);
                return (
                  <div className="flex items-center justify-between gap-2 border border-border px-3 py-2" key={branch.id}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        checked={checked}
                        onChange={(event) => {
                          const ids = event.target.checked
                            ? [...draft.branchIds, branch.id]
                            : draft.branchIds.filter((id) => id !== branch.id);
                          setDraft({
                            ...draft,
                            branchIds: ids,
                            defaultBranchId: ids.includes(draft.defaultBranchId) ? draft.defaultBranchId : (ids[0] ?? ""),
                            employeeId: "",
                          });
                        }}
                        type="checkbox"
                      />
                      {branch.name}
                    </label>
                    <label className="flex items-center gap-1 text-xs text-muted-foreground">
                      <input
                        checked={draft.defaultBranchId === branch.id}
                        disabled={!checked}
                        name="new-user-default-branch"
                        onChange={() => setDraft({ ...draft, defaultBranchId: branch.id, employeeId: "" })}
                        type="radio"
                      />
                      Default
                    </label>
                  </div>
                );
              })}
            </div>
          </fieldset>
          {permissionCodes.includes("users.update") ? (
            <Field id="new-user-employee" label="Employee record (optional)">
              <select
                className={`${selectClassName} max-w-md`}
                id="new-user-employee"
                onChange={(event) => setDraft({ ...draft, employeeId: event.target.value })}
                value={draft.employeeId}
              >
                <option value="">Not linked</option>
                {(employeesQuery.data?.data ?? []).map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.fullName} ({employee.employeeNo})
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <p className="text-xs text-muted-foreground">
            A temporary password is created and shown once. Roles are given after the account exists.
          </p>
          <div className="flex gap-2">
            <Button
              disabled={
                createMutation.isPending ||
                draft.name.trim() === "" ||
                draft.branchIds.length === 0 ||
                (draft.email.trim() === "" && draft.phone.trim() === "")
              }
              type="submit"
            >
              {createMutation.isPending ? "Creating…" : "Create user"}
            </Button>
            <Button onClick={() => setDraft(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {selectedId ? (
        <UserDetail
          accessToken={accessToken}
          actorBranches={assignedBranches}
          actorId={actor.id}
          key={selectedId}
          onClose={() => setSelectedId(null)}
          permissionCodes={permissionCodes}
          requireCsrf={requireCsrf}
          userId={selectedId}
        />
      ) : null}

      {renderList()}
    </section>
  );
};

export { UserManagement };

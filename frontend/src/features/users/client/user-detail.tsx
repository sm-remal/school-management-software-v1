"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { ConfirmActionButton, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AssignedBranch } from "@/features/auth";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { type ManagedUser, statusLabels } from "../types/user.types";
import { TemporaryPasswordNotice } from "./temporary-password-notice";
import {
  changeUserStatus,
  getUser,
  grantUserRole,
  linkUserEmployee,
  listLinkableEmployees,
  listRoles,
  resetUserPassword,
  revokeUserRole,
  setUserBranches,
  updateUser,
} from "./user-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";
const cardClassName = "space-y-4 border border-border bg-card p-5";

const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "The change could not be saved. Please try again.";

const formatDateTime = (value: string | null): string =>
  value ? new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "Never";

const Section = ({ title, children }: Readonly<{ title: string; children: ReactNode }>) => (
  <section className={cardClassName}>
    <h3 className="font-semibold">{title}</h3>
    {children}
  </section>
);

type UserDetailProps = Readonly<{
  userId: string;
  actorId: string;
  permissionCodes: readonly string[];
  actorBranches: readonly AssignedBranch[];
  accessToken: string;
  requireCsrf: () => string;
  onClose: () => void;
}>;

const UserDetail = ({
  userId,
  actorId,
  permissionCodes,
  actorBranches,
  accessToken,
  requireCsrf,
  onClose,
}: UserDetailProps) => {
  const queryClient = useQueryClient();
  const can = (code: string) => permissionCodes.includes(code);
  const isSelf = userId === actorId;
  const detailKey = queryKeys.users.detail(userId);

  const userQuery = useQuery({ queryKey: detailKey, queryFn: () => getUser(userId, accessToken) });
  const rolesQuery = useQuery({
    enabled: can("roles-permissions.assign"),
    queryKey: queryKeys.users.roles(),
    queryFn: () => listRoles(accessToken),
  });

  const [error, setError] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [profile, setProfile] = useState<{ name: string; email: string; phone: string } | null>(null);
  const [branchDraft, setBranchDraft] = useState<{ ids: string[]; defaultId: string } | null>(null);
  const [grantRoleId, setGrantRoleId] = useState("");
  const [grantScope, setGrantScope] = useState("");
  const [employeeBranchId, setEmployeeBranchId] = useState("");
  const [employeeId, setEmployeeId] = useState("");

  const user = userQuery.data?.data;
  const employeeBranch = employeeBranchId || user?.branches.find((b) => b.isDefault)?.id || "";

  const employeesQuery = useQuery({
    enabled: can("users.update") && !!employeeBranch,
    queryKey: queryKeys.users.linkableEmployees(employeeBranch),
    queryFn: () => listLinkableEmployees(employeeBranch, accessToken),
  });

  const onSaved = async (updated: ManagedUser | null): Promise<void> => {
    setError(null);
    if (updated) {
      queryClient.setQueryData(detailKey, { success: true, message: "", data: updated });
    } else {
      await queryClient.invalidateQueries({ queryKey: detailKey });
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.all() });
  };

  // One mutation runner for the many small actions on this panel.
  const action = useMutation({
    mutationFn: async (run: () => Promise<ManagedUser | null>) => run(),
    onSuccess: (updated) => onSaved(updated),
    onError: (mutationError) => setError(messageOf(mutationError)),
  });
  const run = (task: () => Promise<ManagedUser | null>) => action.mutate(task);

  if (userQuery.isPending) return <LoadingState label="Loading user" />;
  if (userQuery.isError || !user) {
    return <ErrorState description={messageOf(userQuery.error)} title="User could not be loaded" />;
  }

  const busy = action.isPending;
  const branchOptions = [
    ...actorBranches.map((branch) => ({ id: branch.id, name: branch.name, own: true })),
    ...user.branches
      .filter((branch) => !actorBranches.some((own) => own.id === branch.id))
      .map((branch) => ({ id: branch.id, name: branch.name, own: false })),
  ];
  const draft = branchDraft ?? {
    ids: user.branches.map((branch) => branch.id),
    defaultId: user.branches.find((branch) => branch.isDefault)?.id ?? "",
  };
  const roles = rolesQuery.data?.data ?? [];

  return (
    <section aria-label={`User ${user.name}`} className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border border-border bg-card p-5">
        <div className="space-y-1">
          <h2 className="font-heading text-xl font-semibold">{user.name}</h2>
          <p className="text-sm text-muted-foreground">
            {[user.email, user.phone].filter(Boolean).join(" · ") || "No sign-in identity"}
          </p>
          <p className="text-xs text-muted-foreground">
            Last sign-in: {formatDateTime(user.lastLoginAt)}
            {user.mustChangePassword ? " · must change password" : ""}
            {user.lockedUntil && new Date(user.lockedUntil) > new Date()
              ? ` · locked until ${formatDateTime(user.lockedUntil)}`
              : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={
              user.status === "ACTIVE"
                ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                : "bg-red-100 px-2 py-1 text-xs text-red-800"
            }
          >
            {statusLabels[user.status]}
          </span>
          <Button onClick={onClose} size="sm" type="button" variant="outline">
            Close
          </Button>
        </div>
      </div>

      {isSelf ? (
        <p className="border border-border bg-muted/40 p-3 text-sm">
          This is your own account. Use <strong>Change password</strong> at the top for your password.
          Status, branches, and roles of your own account can only be changed by another administrator.
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Change not saved" /> : null}
      {temporaryPassword ? (
        <TemporaryPasswordNotice
          onDismiss={() => setTemporaryPassword(null)}
          password={temporaryPassword}
          userName={user.name}
        />
      ) : null}

      {!isSelf && (can("users.update") || can("users.deactivate")) ? (
        <Section title="Account">
          <div className="flex flex-wrap gap-2">
            {user.status !== "ACTIVE" && can("users.update") ? (
              <Button
                className="bg-green-600 text-white hover:bg-green-700"
                disabled={busy}
                onClick={() =>
                  run(async () => (await changeUserStatus(user.id, "activate", accessToken, requireCsrf())).data)
                }
                type="button"
              >
                Activate
              </Button>
            ) : null}
            {user.status === "ACTIVE" && can("users.deactivate") ? (
              <>
                <ConfirmActionButton
                  disabled={busy}
                  onConfirm={() =>
                    run(async () => (await changeUserStatus(user.id, "suspend", accessToken, requireCsrf())).data)
                  }
                  type="button"
                  variant="outline"
                >
                  Suspend
                </ConfirmActionButton>
                <ConfirmActionButton
                  disabled={busy}
                  onConfirm={() =>
                    run(async () => (await changeUserStatus(user.id, "disable", accessToken, requireCsrf())).data)
                  }
                  type="button"
                  variant="destructive"
                >
                  Disable
                </ConfirmActionButton>
              </>
            ) : null}
            {can("users.update") ? (
              <ConfirmActionButton
                disabled={busy}
                onConfirm={() =>
                  run(async () => {
                    const result = await resetUserPassword(user.id, accessToken, requireCsrf());
                    setTemporaryPassword(result.data.temporaryPassword);
                    return null;
                  })
                }
                type="button"
                variant="outline"
              >
                Reset password
              </ConfirmActionButton>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            Suspending or disabling signs the user out everywhere. A reset creates a temporary password
            and signs them out.
          </p>
        </Section>
      ) : null}

      {can("users.update") ? (
        <Section title="Profile">
          {profile ? (
            <form
              className="grid gap-4 sm:grid-cols-3"
              noValidate
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                run(async () => {
                  const updated = (
                    await updateUser(
                      user.id,
                      {
                        name: profile.name.trim(),
                        email: profile.email.trim() || null,
                        phone: profile.phone.trim() || null,
                      },
                      accessToken,
                      requireCsrf(),
                    )
                  ).data;
                  setProfile(null);
                  return updated;
                });
              }}
            >
              {(["name", "email", "phone"] as const).map((field) => (
                <label className="block space-y-2 text-sm font-medium" htmlFor={`user-${field}`} key={field}>
                  <span className="block capitalize">{field}</span>
                  <Input
                    id={`user-${field}`}
                    onChange={(event) => setProfile({ ...profile, [field]: event.target.value })}
                    type={field === "email" ? "email" : "text"}
                    value={profile[field]}
                  />
                </label>
              ))}
              <div className="flex gap-2 sm:col-span-3">
                <Button disabled={busy} type="submit">
                  Save profile
                </Button>
                <Button onClick={() => setProfile(null)} type="button" variant="outline">
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <Button
              onClick={() =>
                setProfile({ name: user.name, email: user.email ?? "", phone: user.phone ?? "" })
              }
              size="sm"
              type="button"
              variant="outline"
            >
              Edit name, email, or phone
            </Button>
          )}
        </Section>
      ) : null}

      <Section title="Branches">
        {!isSelf && can("branches.assign") ? (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              {branchOptions.map((branch) => {
                const checked = draft.ids.includes(branch.id);
                return (
                  <div className="flex items-center justify-between gap-2 border border-border px-3 py-2" key={branch.id}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        checked={checked}
                        disabled={!branch.own}
                        onChange={(event) => {
                          const ids = event.target.checked
                            ? [...draft.ids, branch.id]
                            : draft.ids.filter((id) => id !== branch.id);
                          setBranchDraft({
                            ids,
                            defaultId: ids.includes(draft.defaultId) ? draft.defaultId : (ids[0] ?? ""),
                          });
                        }}
                        type="checkbox"
                      />
                      {branch.name}
                      {branch.own ? "" : " (outside your access)"}
                    </label>
                    <label className="flex items-center gap-1 text-xs text-muted-foreground">
                      <input
                        checked={draft.defaultId === branch.id}
                        disabled={!checked}
                        name="default-branch"
                        onChange={() => setBranchDraft({ ...draft, defaultId: branch.id })}
                        type="radio"
                      />
                      Default
                    </label>
                  </div>
                );
              })}
            </div>
            <Button
              disabled={busy || !branchDraft || draft.ids.length === 0}
              onClick={() =>
                run(async () => {
                  const updated = (
                    await setUserBranches(user.id, draft.ids, draft.defaultId, accessToken, requireCsrf())
                  ).data;
                  setBranchDraft(null);
                  return updated;
                })
              }
              size="sm"
              type="button"
            >
              Save branches
            </Button>
          </div>
        ) : (
          <p className="text-sm">
            {user.branches.map((branch) => `${branch.name}${branch.isDefault ? " (default)" : ""}`).join(", ") ||
              "No branches"}
          </p>
        )}
      </Section>

      <Section title="Roles">
        {user.roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No roles yet. Without a role the user can sign in but sees nothing.</p>
        ) : (
          <ul className="divide-y divide-border">
            {user.roles.map((grant) => (
              <li className="flex items-center justify-between gap-2 py-2 text-sm" key={grant.id}>
                <span>
                  <strong>{grant.roleName}</strong>{" "}
                  <span className="text-muted-foreground">
                    · {grant.branchId ? grant.branchName : "Organization-wide"}
                  </span>
                </span>
                {!isSelf && can("roles-permissions.revoke") ? (
                  <ConfirmActionButton
                    disabled={busy}
                    onConfirm={() =>
                      run(async () => (await revokeUserRole(user.id, grant.id, accessToken, requireCsrf())).data)
                    }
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
        {!isSelf && can("roles-permissions.assign") ? (
          <form
            className="grid gap-3 sm:grid-cols-[2fr_2fr_auto]"
            noValidate
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              run(async () => {
                const updated = (
                  await grantUserRole(
                    user.id,
                    grantRoleId,
                    grantScope === "GLOBAL" ? null : grantScope,
                    accessToken,
                    requireCsrf(),
                  )
                ).data;
                setGrantRoleId("");
                return updated;
              });
            }}
          >
            <select
              aria-label="Role"
              className={selectClassName}
              onChange={(event) => setGrantRoleId(event.target.value)}
              value={grantRoleId}
            >
              <option value="">Choose a role</option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name} ({role.permissionCodes.length} permissions)
                </option>
              ))}
            </select>
            <select
              aria-label="Where the role applies"
              className={selectClassName}
              onChange={(event) => setGrantScope(event.target.value)}
              value={grantScope}
            >
              <option value="">Where it applies</option>
              {user.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  Only in {branch.name}
                </option>
              ))}
              <option value="GLOBAL">Organization-wide (all branches)</option>
            </select>
            <Button disabled={busy || !grantRoleId || !grantScope} type="submit">
              Grant role
            </Button>
          </form>
        ) : null}
      </Section>

      <Section title="Employee record">
        <p className="text-sm">
          {user.employee ? (
            <>
              Linked to <strong>{user.employee.fullName}</strong> ({user.employee.employeeNo})
            </>
          ) : (
            <span className="text-muted-foreground">Not linked to an employee.</span>
          )}
        </p>
        {can("users.update") ? (
          <div className="flex flex-wrap items-end gap-2">
            {user.branches.length > 1 ? (
              <select
                aria-label="Employee branch"
                className={`${selectClassName} max-w-56`}
                onChange={(event) => {
                  setEmployeeBranchId(event.target.value);
                  setEmployeeId("");
                }}
                value={employeeBranch}
              >
                {user.branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              aria-label="Employee"
              className={`${selectClassName} max-w-80`}
              onChange={(event) => setEmployeeId(event.target.value)}
              value={employeeId}
            >
              <option value="">Choose an employee without an account</option>
              {(employeesQuery.data?.data ?? []).map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.fullName} ({employee.employeeNo})
                </option>
              ))}
            </select>
            <Button
              disabled={busy || !employeeId}
              onClick={() =>
                run(async () => {
                  const updated = (await linkUserEmployee(user.id, employeeId, accessToken, requireCsrf())).data;
                  setEmployeeId("");
                  return updated;
                })
              }
              size="sm"
              type="button"
            >
              Link
            </Button>
            {user.employee ? (
              <ConfirmActionButton
                disabled={busy}
                onConfirm={() =>
                  run(async () => (await linkUserEmployee(user.id, null, accessToken, requireCsrf())).data)
                }
                size="sm"
                type="button"
                variant="outline"
              >
                Unlink
              </ConfirmActionButton>
            ) : null}
          </div>
        ) : null}
      </Section>
    </section>
  );
};

export { UserDetail };
